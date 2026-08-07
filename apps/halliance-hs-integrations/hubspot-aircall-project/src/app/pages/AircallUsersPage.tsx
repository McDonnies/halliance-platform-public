import React, { useEffect, useState } from "react";
import {
  Button,
  EmptyState,
  Heading,
  Link,
  LoadingSpinner,
  StatusTag,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Text,
} from "@hubspot/ui-extensions";
import { hubspot } from "@hubspot/ui-extensions";

const API_BASE_URL = "https://your-domain.example.com/halliance-hs-integrations";
const PAGE_SIZE = 25;

type AircallUser = {
  id?: number | string | null;
  name?: string | null;
  direct_link?: string | null;
  availability_status?: string | null;
};

type AircallUsersResponse = {
  users: AircallUser[];
  pagination: {
    page: number;
    per_page: number;
    total: number;
    page_count: number;
  };
};

export const AircallUsersPage = () => {
  const [users, setUsers] = useState<AircallUser[]>([]);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);

  const loadUsers = async (nextPage: number) => {
    setLoading(true);
    setError(null);

    try {
      const response = await hubspot.fetch(
        `${API_BASE_URL}/api/aircall/users?page=${nextPage}&per_page=${PAGE_SIZE}`,
        {
          method: "GET",
        },
      );

      const data = (await response.json()) as AircallUsersResponse | { error?: string };

      if (!response.ok) {
        throw new Error("error" in data && data.error ? data.error : "Failed to load Aircall users");
      }

      const result = data as AircallUsersResponse;
      setUsers(result.users || []);
      setPage(result.pagination?.page || nextPage);
      setPageCount(result.pagination?.page_count || 1);
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : "Failed to load Aircall users");
    } finally {
      setLoading(false);
    }
  };

  const updateUserStatus = async (userId: string, availabilityStatus: "available" | "unavailable") => {
    setUpdatingUserId(userId);
    setError(null);

    try {
      const response = await hubspot.fetch(`${API_BASE_URL}/api/aircall/users/${userId}/status`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: {
          availability_status: availabilityStatus,
        },
      });

      const data = (await response.json()) as { error?: string };

      if (!response.ok) {
        throw new Error(data.error || "Failed to update Aircall user");
      }

      await loadUsers(page);
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Failed to update Aircall user");
    } finally {
      setUpdatingUserId(null);
    }
  };

  useEffect(() => {
    void loadUsers(1);
  }, []);

  if (loading) {
    return (
      <>
        <Heading>Aircall Users</Heading>
        <LoadingSpinner label="Loading Aircall users" />
      </>
    );
  }

  return (
    <>
      <Heading>Aircall Users</Heading>

      {error ? <Text>{error}</Text> : null}

      {users.length === 0 ? (
        <EmptyState
          title="No Aircall users found"
          layout="vertical"
          imageName="contacts"
        >
          <Text>No users were returned by the Aircall API.</Text>
        </EmptyState>
      ) : (
        <Table
          paginated
          page={page}
          pageCount={pageCount}
          onPageChange={(nextPage) => {
            void loadUsers(nextPage);
          }}
          showButtonLabels
          showFirstLastButtons
        >
          <TableHead>
            <TableRow>
              <TableHeader>Name</TableHeader>
              <TableHeader>Direct link</TableHeader>
              <TableHeader>Status</TableHeader>
              <TableHeader>Action</TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {users.map((user) => {
              const userId = String(user.id || "");
              const isAvailable = user.availability_status === "available";
              const nextStatus = isAvailable ? "unavailable" : "available";
              const buttonLabel = isAvailable ? "Set unavailable" : "Set available";

              return (
                <TableRow key={userId}>
                  <TableCell>{user.name || "-"}</TableCell>
                  <TableCell>
                    {user.direct_link ? (
                      <Link
                        href={{
                          url: user.direct_link,
                          external: true,
                        }}
                      >
                        {user.direct_link}
                      </Link>
                    ) : (
                      "-"
                    )}
                  </TableCell>
                  <TableCell>
                    <StatusTag variant={isAvailable ? "success" : "default"}>
                      {user.availability_status || "unknown"}
                    </StatusTag>
                  </TableCell>
                  <TableCell>
                    <Button
                      onClick={() => {
                        void updateUserStatus(userId, nextStatus);
                      }}
                      disabled={!userId || updatingUserId === userId}
                    >
                      {buttonLabel}
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </>
  );
};
