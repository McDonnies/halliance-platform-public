import React, { ReactNode } from "react";
import { hubspot } from "@hubspot/ui-extensions";
import {
  createPageRouter,
  PageRoutes,
} from "@hubspot/ui-extensions/pages";
import { AircallUsersPage } from "./AircallUsersPage";

type PageLayoutProps = {
  children: ReactNode;
};

const PageLayout = ({ children }: PageLayoutProps) => {
  return <>{children}</>;
};

const PageRouter = createPageRouter(
  <PageRoutes layoutComponent={PageLayout}>
    <PageRoutes.IndexRoute component={AircallUsersPage} />
  </PageRoutes>
);

hubspot.extend<"pages">(() => <PageRouter />);
