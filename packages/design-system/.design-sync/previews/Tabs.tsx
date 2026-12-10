import { Tabs, TabsList, TabsPanel, TabsTab } from "@howardism/design-system";

export const Default = () => (
  <Tabs className="w-96" defaultValue="notes">
    <TabsList aria-label="Domain information">
      <TabsTab value="notes">Notes</TabsTab>
      <TabsTab value="sources">Sources</TabsTab>
      <TabsTab value="questions">Questions</TabsTab>
    </TabsList>
    <TabsPanel value="notes">
      <p className="text-sm">
        42 notes in Evals & Benchmarks, revised 23 Nov 2026.
      </p>
    </TabsPanel>
    <TabsPanel value="sources">
      <p className="text-sm">118 sources cited across this domain.</p>
    </TabsPanel>
    <TabsPanel value="questions">
      <p className="text-sm">9 open questions.</p>
    </TabsPanel>
  </Tabs>
);

export const LineVariant = () => (
  <Tabs className="w-96" defaultValue="sources">
    <TabsList aria-label="Domain information" variant="line">
      <TabsTab value="notes">Notes</TabsTab>
      <TabsTab value="sources">Sources</TabsTab>
      <TabsTab disabled value="questions">
        Questions
      </TabsTab>
    </TabsList>
    <TabsPanel value="notes">
      <p className="text-sm">
        42 notes in Evals & Benchmarks, revised 23 Nov 2026.
      </p>
    </TabsPanel>
    <TabsPanel value="sources">
      <p className="text-sm">118 sources cited across this domain.</p>
    </TabsPanel>
  </Tabs>
);
