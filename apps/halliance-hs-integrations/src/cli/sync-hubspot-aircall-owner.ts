import 'dotenv/config';
import { AircallClient, AircallHttpClient, HubSpotClient } from '@halliance/api-clients';
import { syncHubSpotOwnerToAircallLogger, getErrorContext } from '@config/logger';
import { SyncHubSpotOwnerToAircallUseCase } from '@modules/aircall-owner-sync/application/use-cases/sync-hubspot-owner-to-aircall.use-case';
import { DedupeLockService } from '@shared/infrastructure/locks/dedupe-lock.service';
import { QueueService } from '@shared/infrastructure/queue/queue';

function getNamedArgument(name: string): string {
    const index = process.argv.findIndex((arg) => arg === name);
    if (index < 0) {
        return '';
    }

    return process.argv[index + 1]?.trim() || '';
}

async function sleep(ms: number): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
}

type OwnerSyncSummary = {
    processedContacts: number;
    succeeded: number;
    failed: number;
    skipped: number;
};

async function syncOwnerContacts(
    ownerId: string,
    hubspotClient: HubSpotClient,
    syncHubSpotOwnerToAircallUseCase: SyncHubSpotOwnerToAircallUseCase,
): Promise<OwnerSyncSummary> {
    const contacts = [];
    let total: number | undefined;
    let after = '';

    do {
        const contactsResult = await hubspotClient.searchContactsByOwner(ownerId, {
            limit: 100,
            ...(after ? { after } : {}),
        });

        if (!contactsResult.ok) {
            throw new Error(`Failed to search HubSpot contacts by owner ${ownerId}: ${contactsResult.error}`);
        }

        if (total == null) {
            total = contactsResult.data.total;
        }

        contacts.push(
            ...contactsResult.data.results.filter((contact) => {
                return Boolean(contact.id?.trim()) && Boolean(contact.properties?.phone?.trim());
            }),
        );

        after = contactsResult.data.paging?.next?.after?.trim() || '';
    } while (after);

    syncHubSpotOwnerToAircallLogger.info(
        { ownerId, total: total ?? contacts.length, contactsWithPhone: contacts.length },
        'HubSpot contacts loaded for owner sync',
    );

    let succeeded = 0;
    let failed = 0;
    let skipped = 0;

    for (const [index, contact] of contacts.entries()) {
        syncHubSpotOwnerToAircallLogger.info({ ownerId, contactId: contact.id, phone: contact.properties?.phone ?? null }, 'Processing HubSpot contact');

        try {
            const result = await syncHubSpotOwnerToAircallUseCase.execute({
                contactId: contact.id,
                ownerId,
                propertyName: 'hubspot_owner_id',
                subscriptionType: 'cli.ownerSync',
            });

            if (result.status === 'synced') {
                succeeded += 1;
            } else {
                skipped += 1;
            }
        } catch (error) {
            failed += 1;
            syncHubSpotOwnerToAircallLogger.error(
                { ...getErrorContext(error), ownerId, contactId: contact.id, phone: contact.properties?.phone ?? null },
                'Contact sync failed, continuing with next contact',
            );
        }

        if (index < contacts.length - 1) {
            await sleep(500);
        }
    }

    return {
        processedContacts: contacts.length,
        succeeded,
        failed,
        skipped,
    };
}

async function run() {
    const ownerId = getNamedArgument('--owner-id');
    const teamId = getNamedArgument('--team-id');

    if ((!ownerId && !teamId) || (ownerId && teamId)) {
        syncHubSpotOwnerToAircallLogger.error(
            { argv: process.argv.slice(2) },
            'Pass exactly one parameter: --owner-id <value> or --team-id <value>',
        );
        process.exit(1);
    }

    try {
        syncHubSpotOwnerToAircallLogger.info(
            { ownerId: ownerId || null, teamId: teamId || null },
            'Starting CLI: HubSpot owner sync to Aircall',
        );

        const queueService = new QueueService();
        const hubspotClient = new HubSpotClient(process.env.HUBSPOT_ACCESS_TOKEN || '');
        const aircallClient = new AircallClient(process.env.AIRCALL_API_ID || '', process.env.AIRCALL_API_TOKEN || '');
        const aircallHttpClient = new AircallHttpClient(
            process.env.AIRCALL_HTTP_EMAIL || '',
            process.env.AIRCALL_HTTP_PASSWORD || '',
        );
        const dedupeLockService = new DedupeLockService(queueService.getRedisConnection());
        const syncHubSpotOwnerToAircallUseCase = new SyncHubSpotOwnerToAircallUseCase(
            hubspotClient,
            aircallClient,
            aircallHttpClient,
            dedupeLockService,
        );

        let processedContacts = 0;
        let succeeded = 0;
        let failed = 0;
        let skipped = 0;

        if (ownerId) {
            const summary = await syncOwnerContacts(
                ownerId,
                hubspotClient,
                syncHubSpotOwnerToAircallUseCase,
            );

            processedContacts += summary.processedContacts;
            succeeded += summary.succeeded;
            failed += summary.failed;
            skipped += summary.skipped;
        } else {
            const teamsResult = await hubspotClient.getTeams();
            if (!teamsResult.ok) {
                throw new Error(`Failed to load HubSpot teams: ${teamsResult.error}`);
            }

            const team = teamsResult.data.results.find((item: { id: string }) => item.id?.trim() === teamId);
            if (!team) {
                throw new Error(`HubSpot team ${teamId} was not found`);
            }

            const teamOwnerIds = Array.from(
                new Set([
                    ...(team.userIds ?? []),
                    ...(team.secondaryUserIds ?? []),
                ].map((id) => id.trim()).filter(Boolean)),
            );

            syncHubSpotOwnerToAircallLogger.info(
                { teamId, teamName: team.name ?? null, ownerIds: teamOwnerIds },
                'HubSpot team loaded for owner sync',
            );

            for (const teamOwnerId of teamOwnerIds) {
                const summary = await syncOwnerContacts(
                    teamOwnerId,
                    hubspotClient,
                    syncHubSpotOwnerToAircallUseCase,
                );

                processedContacts += summary.processedContacts;
                succeeded += summary.succeeded;
                failed += summary.failed;
                skipped += summary.skipped;
            }
        }

        syncHubSpotOwnerToAircallLogger.info(
            { ownerId: ownerId || null, teamId: teamId || null, processedContacts, succeeded, failed, skipped },
            'CLI finished: HubSpot owner sync to Aircall',
        );
        process.exit(failed > 0 ? 1 : 0);
    } catch (error) {
        syncHubSpotOwnerToAircallLogger.error(
            { ...getErrorContext(error), ownerId: ownerId || null, teamId: teamId || null },
            'CLI failed: HubSpot owner sync to Aircall',
        );
        process.exit(1);
    }
}

run();
