import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, DynamicTable, Heading, Inline, Label, Link, Lozenge, SectionMessage,
  Select, Spinner, Stack, Text, Textfield
} from '@forge/react';
import { invoke } from '@forge/bridge';

function useRadarQuery(name, parameter, value, revision) {
  const [result, setResult] = useState({ loading: Boolean(value) });
  useEffect(() => {
    if (!value) return;
    let active = true;
    setResult({ loading: true });
    invoke(name, { [parameter]: value }).then(
      data => { if (active) setResult({ data }); },
      error => { if (active) setResult({ error: error.message }); }
    );
    return () => { active = false; };
  }, [name, parameter, value, revision]);
  return result;
}

function IssueTable({ rows, emptyMessage }) {
  if (!rows.items.length) return <Text>{emptyMessage}</Text>;
  return <Stack space="space.100">
    <DynamicTable
      head={{ cells: [
        { key: 'issue', content: 'Issue', width: 38 },
        { key: 'status', content: 'Status and assignee', width: 23 },
        { key: 'signals', content: 'Risk signals', width: 39 }
      ] }}
      rows={rows.items.map(issue => ({ key: issue.key, cells: [
        { key: issue.key, content: <Stack space="space.050"><Link href={issue.href}>{issue.key}</Link><Text>{issue.summary}</Text></Stack> },
        { key: issue.status, content: <Stack space="space.050">
          <Lozenge appearance={issue.done ? 'success' : 'default'}>{issue.status}</Lozenge>
          <Text>{issue.assignee ?? 'Unassigned'}</Text>
        </Stack> },
        { key: String(issue.risk.score), content: <Stack space="space.050">
          <Lozenge appearance={issue.risk.score >= 5 ? 'removed' : issue.risk.score ? 'inprogress' : 'default'}>
            {issue.risk.score ? `Score ${issue.risk.score}` : 'No recorded signals'}
          </Lozenge>
          {issue.risk.signals.map(({ code, detail }) => <Text key={code}>{detail}</Text>)}
          {issue.risk.unknown.length > 0 && <Text>Unknown: {issue.risk.unknown.join(', ')}</Text>}
        </Stack> }
      ] }))}
    />
    {rows.omitted > 0 && <Text>Showing {rows.items.length} of {rows.total} scanned matches.</Text>}
  </Stack>;
}

function DeploymentView({ result }) {
  const { data, error, loading } = result;
  if (loading) return <Spinner />;
  if (error) return <SectionMessage appearance="error" title={error} />;
  if (!data) return null;
  const { baseline } = data;
  return <Stack space="space.150">
    {data.partial && <SectionMessage appearance="warning" title="Partial Jira results">
      <Text>The scan hit its page limit. A later receipt or additional changes may be outside the scan.</Text>
    </SectionMessage>}
    {baseline ? <>
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Lozenge appearance="success">Successful receipt</Lozenge>
        {baseline.demo && <Lozenge>Demo data</Lozenge>}
        <Link href={baseline.href}>{baseline.key}</Link>
        <Text>{baseline.release ?? baseline.environment} · {baseline.deployedAt}</Text>
      </Inline>
      <IssueTable rows={data.changes} emptyMessage="No recorded merges after this deployment." />
      {data.unknownMergeTime.total > 0 && <Text>Merge time unavailable or invalid for {data.unknownMergeTime.total} change record(s).</Text>}
    </> : <SectionMessage appearance="information" title="No successful deployment receipt">
      <Text>Record a successful deployment for this environment to calculate the change window.</Text>
    </SectionMessage>}
  </Stack>;
}

function ReleaseView({ result }) {
  const { data, error, loading } = result;
  if (loading) return <Spinner />;
  if (error) return <SectionMessage appearance="error" title={error} />;
  if (!data) return null;
  const shown = new Set(data.risky.items.map(issue => issue.key));
  const releaseIssues = [...data.risky.items, ...data.issues.items.filter(issue => !shown.has(issue.key))].slice(0, 30);
  return <Stack space="space.150">
    {data.partial && <SectionMessage appearance="warning" title="Partial Jira results">
      <Text>The scan hit its page limit. Additional release issues may exist.</Text>
    </SectionMessage>}
    <Inline space="space.200" shouldWrap>
      <Lozenge appearance={data.version.released ? 'success' : 'default'}>{data.version.released ? 'Released' : 'Unreleased'}</Lozenge>
      <Text>{data.coverage.done} of {data.coverage.scanned} issues done</Text>
      <Text>{data.risky.total} with risk signals</Text>
      <Text>{data.coverage.incompleteRiskEvidence} with missing risk evidence</Text>
    </Inline>
    <SectionMessage appearance={data.blockers.total ? 'warning' : 'success'} title={data.blockers.total ? `${data.blockers.total} items need release attention` : 'No open blockers in the scanned issues'}>
      <Stack space="space.100">
        {data.blockers.items.slice(0, 6).map(blocker => <Inline key={blocker.key} space="space.100" shouldWrap>
          <Link href={blocker.href}>{blocker.key}</Link>
          <Text>{blocker.summary} · {blocker.reasons.join(', ')}</Text>
        </Inline>)}
        {data.blockers.total > 6 && <Text>Showing the first 6. Ask Change Radar for release blockers to see more.</Text>}
      </Stack>
    </SectionMessage>
    <Heading size="small">Release issues</Heading>
    <IssueTable rows={{ ...data.issues, items: releaseIssues }} emptyMessage="No issues use this fix version." />
  </Stack>;
}

function App() {
  const [versions, setVersions] = useState({ loading: true });
  const [version, setVersion] = useState(null);
  const [draft, setDraft] = useState('production');
  const [environment, setEnvironment] = useState({ slug: 'production', revision: 0 });
  const deployment = useRadarQuery('changes', 'environment', environment.slug, environment.revision);
  const release = useRadarQuery('release', 'version', version?.value);

  useEffect(() => {
    invoke('versions').then(items => {
      const options = [...items].sort((a, b) => Number(a.released) - Number(b.released))
        .map(item => ({ label: item.name, value: item.id }));
      setVersions({ options });
      setVersion(options[0] ?? null);
    }, error => setVersions({ error: error.message }));
  }, []);

  return <Stack space="space.300">
    <Stack space="space.100">
      <Heading size="large">Change Radar</Heading>
      <Text>Review recorded merges since a deployment and check what still needs attention in your release.</Text>
    </Stack>
    <Stack space="space.150">
      <Heading size="medium">Since last deployment</Heading>
      <Label labelFor="environment">Environment</Label>
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Textfield id="environment" value={draft} onChange={event => setDraft(event.target.value)} />
        <Button appearance="primary" isDisabled={!draft.trim()} onClick={() => setEnvironment(previous => ({ slug: draft.trim(), revision: previous.revision + 1 }))}>Check deployment</Button>
      </Inline>
      <DeploymentView result={deployment} />
    </Stack>
    <Stack space="space.150">
      <Heading size="medium">Release readiness</Heading>
      {versions.loading && <Spinner />}
      {versions.error && <SectionMessage appearance="error" title={versions.error} />}
      {versions.options?.length > 0 && <>
        <Label labelFor="release">Fix version</Label>
        <Select inputId="release" options={versions.options} value={version} onChange={setVersion} />
        <ReleaseView result={release} />
      </>}
      {versions.options?.length === 0 && <Text>Create a Jira version to see release issues and blockers.</Text>}
    </Stack>
  </Stack>;
}

ForgeReconciler.render(<App />);
