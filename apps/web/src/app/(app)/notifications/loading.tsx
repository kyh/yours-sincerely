import { Spinner } from "@repo/ui/components/spinner";

import { PageContent, PageHeader } from "#/components/layout/page-layout.tsx";

const Loading = () => (
  <>
    <PageHeader title="Notifications" />
    <PageContent className="flex justify-center">
      <Spinner />
    </PageContent>
  </>
);

export default Loading;
