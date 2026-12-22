import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, ButtonGroup, Code, CodeBlock, DynamicTable, Heading, Inline,
  Label, Link, Lozenge, SectionMessage, Select, Spinner, Stack, Tab, TabList,
  TabPanel, Tabs, Text, Textfield, useProductContext
} from '@forge/react';
import { invoke, rovo } from '@forge/bridge';

function useRadarQuery(name, payload, enabled, revision) {
  const serialized = JSON.stringify(payload ?? {});
  const [result, setResult] = useState({ loading: Boolean(enabled) });
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    setResult({ loading: true });
    invoke(name, JSON.parse(serialized)).then(
      data => { if (active) setResult({ data }); },
      error => { if (active) setResult({ error: error.message }); }
    );
    return () => { active = false; };
  }, [name, serialized, enabled, revision]);
  return result;
}

function parentDirOrFile(filePath) {
  if (!filePath) return '';
  const idx = filePath.lastIndexOf('/');
  return idx > 0 ? filePath.slice(0, idx) : filePath;
}

function IssueTable({ rows, emptyMessage, onAskPath }) {
  if (!rows.items.length) return <Text>{emptyMessage}</Text>;
  return <Stack space="space.100">
    <DynamicTable
      rowsPerPage={15}
      head={{ cells: [
        { key: 'issue', content: 'Issue & merge evidence', width: 32 },
        { key: 'diff', content: 'Changed paths & size', width: 24 },
        { key: 'status', content: 'Status & assignee', width: 16 },
        { key: 'signals', content: 'Risk breakdown', width: 28 }
      ] }}
      rows={rows.items.map(issue => {
        const previewPaths = issue.paths?.slice(0, 3) ?? [];
        const extraPaths = Math.max(0, (issue.paths?.length ?? 0) - previewPaths.length);
        const ownerTarget = previewPaths[0] ? parentDirOrFile(previewPaths[0]) : null;
        return {
          key: issue.key,
          cells: [
            {
              key: issue.key,
              content: <Stack space="space.050">
                <Inline space="space.100" alignBlock="center" shouldWrap>
                  <Link href={issue.href}>{issue.key}</Link>
                  <Lozenge>{issue.type}</Lozenge>
                  {issue.demo && <Lozenge>Demo</Lozenge>}
                </Inline>
                <Text>{issue.summary}</Text>
                {(issue.author || issue.mergeTime || issue.source) && (
                  <Inline space="space.100" alignBlock="center" shouldWrap>
                    {issue.author && <Text>Author: {issue.author}</Text>}
                    {issue.mergeTime && <Text>Merged: {issue.mergeTime}</Text>}
                    {issue.source && <Link href={issue.source} openNewTab>CI run</Link>}
                  </Inline>
                )}
              </Stack>
            },
            {
              key: `${issue.key}-diff`,
              content: <Stack space="space.050">
                {issue.lines != null && <Lozenge appearance={issue.risk.signals.some(s => s.code === 'large-diff') ? 'moved' : 'default'}>
                  {issue.lines} lines
                </Lozenge>}
                {previewPaths.map(file => <Code key={file}>{file}</Code>)}
                {extraPaths > 0 && <Text>+{extraPaths} more file(s)</Text>}
                {!previewPaths.length && issue.lines == null && <Text>No diff recorded</Text>}
                {ownerTarget && onAskPath && (
                  <Button appearance="subtle" onClick={() => onAskPath(ownerTarget)}>
                    Who owns {ownerTarget}?
                  </Button>
                )}
              </Stack>
            },
            {
              key: `${issue.key}-${issue.status}`,
              content: <Stack space="space.050">
                <Lozenge appearance={issue.done ? 'success' : 'default'}>{issue.status}</Lozenge>
                <Text>{issue.assignee ?? 'Unassigned'}</Text>
              </Stack>
            },
            {
              key: `${issue.key}-${issue.risk.score}`,
              content: <Stack space="space.050">
                <Lozenge appearance={issue.risk.score >= 5 ? 'removed' : issue.risk.score ? 'inprogress' : 'default'}>
                  {issue.risk.score ? `Score ${issue.risk.score}` : 'No recorded signals'}
                </Lozenge>
                {issue.risk.signals.map(({ code, detail }) => <Text key={code}>{detail}</Text>)}
                {issue.risk.unknown.length > 0 && <Text>Unknown: {issue.risk.unknown.join(', ')}</Text>}
              </Stack>
            }
          ]
        };
      })}
    />
    {rows.omitted > 0 && <Text>Showing {rows.items.length} of {rows.total} scanned matches.</Text>}
  </Stack>;
}

function EnvironmentComparison({ result, activeEnv, onSelectEnv }) {
  const { data, error, loading } = result;
  if (loading) return <Spinner />;
  if (error) return <SectionMessage appearance="error" title={error} />;
  if (!data?.environments?.length) return null;

  return <Stack space="space.100">
    <Heading size="small">Environment comparison</Heading>
    <DynamicTable
      head={{ cells: [
        { key: 'env', content: 'Environment', width: 18 },
        { key: 'baseline', content: 'Latest successful baseline', width: 32 },
        { key: 'failed', content: 'Later failed rollouts', width: 24 },
        { key: 'drift', content: 'Merges since baseline', width: 16 },
        { key: 'action', content: 'Inspect', width: 10 }
      ] }}
      rows={data.environments.map(item => ({
        key: item.environment,
        cells: [
          {
            key: item.environment,
            content: <Inline space="space.100" alignBlock="center" shouldWrap>
              <Code>{item.environment}</Code>
              {item.environment === activeEnv && <Lozenge appearance="inprogress">Selected</Lozenge>}
            </Inline>
          },
          {
            key: `${item.environment}-baseline`,
            content: item.baseline ? <Stack space="space.050">
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Lozenge appearance="success">{item.baseline.release ?? 'Successful'}</Lozenge>
                <Link href={item.baseline.href}>{item.baseline.key}</Link>
              </Inline>
              <Text>{item.baseline.deployedAt}</Text>
            </Stack> : <Lozenge>No successful baseline</Lozenge>
          },
          {
            key: `${item.environment}-failed`,
            content: item.latestFailed ? <Stack space="space.050">
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Lozenge appearance="removed">{item.ignoredFailedCount} ignored ({item.latestFailed.state})</Lozenge>
                <Link href={item.latestFailed.href}>{item.latestFailed.key}</Link>
              </Inline>
              <Text>{item.latestFailed.release ?? item.environment} · {item.latestFailed.deployedAt}</Text>
            </Stack> : <Text>None after cutoff</Text>
          },
          {
            key: `${item.environment}-drift`,
            content: item.baseline ? <Stack space="space.050">
              <Text>{item.changesSinceCount} merge(s)</Text>
              {item.maxRiskScore > 0 && (
                <Lozenge appearance={item.maxRiskScore >= 5 ? 'removed' : 'inprogress'}>
                  Max score {item.maxRiskScore}
                </Lozenge>
              )}
            </Stack> : <Text>Unknown window</Text>
          },
          {
            key: `${item.environment}-btn`,
            content: <Button
              appearance={item.environment === activeEnv ? 'subtle' : 'default'}
              onClick={() => onSelectEnv(item.environment)}
            >
              {item.environment === activeEnv ? 'Viewing' : 'Inspect'}
            </Button>
          }
        ]
      }))}
    />
  </Stack>;
}

function DeploymentView({ result, onAskPath }) {
  const { data, error, loading } = result;
  if (loading) return <Spinner />;
  if (error) return <SectionMessage appearance="error" title={error} />;
  if (!data) return null;
  const { baseline, ignoredFailedDeployments } = data;
  const failedItems = ignoredFailedDeployments?.items ?? [];

  return <Stack space="space.150">
    {data.partial && <SectionMessage appearance="warning" title="Partial Jira results">
      <Text>The scan hit its page limit. A later receipt or additional changes may be outside the scan.</Text>
    </SectionMessage>}
    {failedItems.length > 0 && (
      <SectionMessage
        appearance="warning"
        title={`${ignoredFailedDeployments.total} non-successful deployment receipt(s) ignored for cutoff`}
      >
        <Stack space="space.050">
          <Text>Failed or aborted rollouts never advance an environment baseline:</Text>
          {failedItems.slice(0, 4).map(item => (
            <Inline key={item.key} space="space.100" alignBlock="center" shouldWrap>
              <Lozenge appearance="removed">{item.state}</Lozenge>
              <Link href={item.href}>{item.key}</Link>
              <Text>{item.release ?? item.environment} · {item.deployedAt}</Text>
              {item.source && <Link href={item.source} openNewTab>CI run</Link>}
            </Inline>
          ))}
        </Stack>
      </SectionMessage>
    )}
    {baseline ? <>
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Lozenge appearance="success">Baseline receipt</Lozenge>
        {baseline.demo && <Lozenge>Demo data</Lozenge>}
        <Link href={baseline.href}>{baseline.key}</Link>
        <Text>{baseline.release ?? baseline.environment} · {baseline.deployedAt}</Text>
        {baseline.source && <Link href={baseline.source} openNewTab>Deployment run</Link>}
      </Inline>
      <IssueTable
        rows={data.changes}
        emptyMessage="No recorded merges after this deployment."
        onAskPath={onAskPath}
      />
      {data.unknownMergeTime.total > 0 && (
        <Text>Merge timestamp unavailable or future-dated on {data.unknownMergeTime.total} recorded change issue(s).</Text>
      )}
    </> : <SectionMessage appearance="information" title={`No successful deployment receipt for "${data.environment}"`}>
      <Stack space="space.050">
        <Text>
          Open Release Readiness and choose a Jira version to see blockers. Release Notes Draft groups completed work separately.
        </Text>
        <Text>
          To compare rollouts, record deployments and code changes in Jira. For sample data, follow the README in a disposable project.
        </Text>
      </Stack>
    </SectionMessage>}
  </Stack>;
}

function ReleaseView({ result, onAskPath }) {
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
    <Inline space="space.150" alignBlock="center" shouldWrap>
      <Lozenge appearance={data.version.released ? 'success' : 'inprogress'}>
        {data.version.released ? 'Released' : 'Unreleased'}
      </Lozenge>
      <Text>{data.coverage.done} of {data.coverage.scanned} issues done</Text>
      <Text>{data.risky.total} with risk signals</Text>
      <Text>{data.coverage.incompleteRiskEvidence} with incomplete diff/link evidence</Text>
    </Inline>
    <SectionMessage
      appearance={data.blockers.total ? 'warning' : 'success'}
      title={data.blockers.total ? `${data.blockers.total} item(s) need release attention` : 'No open blockers in the scanned issues'}
    >
      <Stack space="space.100">
        {data.blockers.items.slice(0, 10).map(blocker => (
          <Inline key={blocker.key} space="space.100" alignBlock="center" shouldWrap>
            <Link href={blocker.href}>{blocker.key}</Link>
            {blocker.status && <Lozenge>{blocker.status}</Lozenge>}
            <Text>{blocker.summary}</Text>
            <Text>· {blocker.reasons.join(', ')}{blocker.assignee ? ` (${blocker.assignee})` : ''}</Text>
          </Inline>
        ))}
        {data.blockers.total > 10 && <Text>Showing the first 10 of {data.blockers.total} blockers.</Text>}
      </Stack>
    </SectionMessage>
    <Heading size="small">Release issues (highest risk first)</Heading>
    <IssueTable
      rows={{ ...data.issues, items: releaseIssues }}
      emptyMessage="No issues use this fix version."
      onAskPath={onAskPath}
    />
  </Stack>;
}

function NotesView({ result }) {
  const { data, error, loading } = result;
  if (loading) return <Spinner />;
  if (error) return <SectionMessage appearance="error" title={error} />;
  if (!data) return null;
  return <Stack space="space.150">
    {data.partial && <SectionMessage appearance="warning" title="Partial Jira results">
      <Text>Verify remaining release issues in Jira before publishing external notes.</Text>
    </SectionMessage>}
    <Inline space="space.150" alignBlock="center" shouldWrap>
      <Lozenge appearance="new">Draft only</Lozenge>
      <Text>{data.coverage.done} completed issue(s) included</Text>
      <Text>{data.blockers.total} open blocker(s) held separate</Text>
      <Text>{data.risky.total} flagged risk item(s)</Text>
    </Inline>
    <Text>
      Copy this Markdown brief into Confluence, Slack, or GitHub Releases—or request the exact same draft from Claude Code, Cursor, or Rovo Studio via the release-notes-draft MCP tool.
    </Text>
    <CodeBlock
      language="markdown"
      text={data.markdown}
      showLineNumbers={false}
      shouldWrapLongLines={true}
    />
  </Stack>;
}

function ContactsView({ result }) {
  const { data, error, loading } = result;
  if (loading) return <Spinner />;
  if (error) return <SectionMessage appearance="error" title={error} />;
  if (!data) return null;
  return <Stack space="space.150">
    {data.partial && <SectionMessage appearance="warning" title="Partial Jira results">
      <Text>Additional path contributors may exist beyond the scanned Jira pages.</Text>
    </SectionMessage>}
    <Text>{data.coverage}</Text>
    {data.contacts.items.length > 0 ? (
      <DynamicTable
        head={{ cells: [
          { key: 'name', content: 'Suggested reviewer', width: 28 },
          { key: 'role', content: 'Evidence source', width: 24 },
          { key: 'activity', content: 'Recorded touches & latest merge', width: 26 },
          { key: 'issues', content: 'Jira evidence', width: 22 }
        ] }}
        rows={data.contacts.items.map(person => ({
          key: `${person.role}-${person.name}`,
          cells: [
            { key: person.name, content: <Text>{person.name}</Text> },
            {
              key: person.role,
              content: <Lozenge appearance={person.role === 'Recorded change author' ? 'success' : 'default'}>
                {person.role}
              </Lozenge>
            },
            {
              key: `${person.name}-activity`,
              content: <Stack space="space.050">
                <Text>{person.matches} matching change(s)</Text>
                <Text>{person.latestMerge ?? 'Merge timestamp unknown'}</Text>
              </Stack>
            },
            {
              key: `${person.name}-evidence`,
              content: <Inline space="space.100" shouldWrap>
                {person.evidence.map(item => <Link key={item.key} href={item.href}>{item.key}</Link>)}
              </Inline>
            }
          ]
        }))}
      />
    ) : (
      <SectionMessage appearance="information" title={`No recorded contributors found under "${data.path}"`}>
        <Text>Try a parent directory such as db/migrations, infra, contracts, or checkout.</Text>
      </SectionMessage>
    )}
  </Stack>;
}

function App() {
  const context = useProductContext();
  const [activeTab, setActiveTab] = useState(0);
  const [revision, setRevision] = useState(0);
  const [versions, setVersions] = useState({ loading: true });
  const [version, setVersion] = useState(null);
  const [openingRovo, setOpeningRovo] = useState(false);
  const [rovoError, setRovoError] = useState('');
  const [envInput, setEnvInput] = useState('production');
  const [environment, setEnvironment] = useState('production');
  const [pathInput, setPathInput] = useState('db/migrations');
  const [targetPath, setTargetPath] = useState('db/migrations');

  const rulesQuery = useRadarQuery('activeRules', {}, true, revision);
  const envOverview = useRadarQuery('environments', {}, true, revision);
  const deployment = useRadarQuery('changes', { environment }, Boolean(environment), revision);
  const release = useRadarQuery('release', { version: version?.value }, Boolean(version?.value), revision);
  const notes = useRadarQuery('notes', { version: version?.value }, Boolean(version?.value), revision);
  const contacts = useRadarQuery('contacts', { path: targetPath }, Boolean(targetPath), revision);

  useEffect(() => {
    invoke('versions').then(items => {
      const options = [...items]
        .sort((a, b) => Number(a.released) - Number(b.released))
        .map(item => ({
          label: `${item.name} (${item.released ? 'Released' : 'Unreleased'})`,
          name: item.name,
          value: item.id
        }));
      setVersions({ options });
      setVersion(current => current ?? options[0] ?? null);
    }, error => setVersions({ error: error.message }));
  }, [revision]);

  async function openRovoAgent() {
    setRovoError('');
    setOpeningRovo(true);
    try {
      if (!(await rovo.isEnabled())) {
        setRovoError('Rovo Chat is unavailable on this Jira site.');
        return;
      }
      const projectKey = context?.extension?.project?.key;
      const project = projectKey ? `in ${projectKey}` : 'in this Jira project';
      const versionName = versions.options?.find(option => option.value === version?.value)?.name;
      const prompt = versionName
        ? `Can we retry release ${versionName} ${project}? What blocks it, what changed since production last succeeded, and who should we ask? Cite the Jira keys.`
        : `What changed since production last succeeded ${project}? Ask me which Jira version to check for blockers. Cite the Jira keys.`;
      await rovo.open({ type: 'forge', agentKey: 'change-radar-agent', agentName: 'Change Radar', prompt });
    } catch {
      setRovoError('Could not open Rovo Chat. Try again.');
    } finally {
      setOpeningRovo(false);
    }
  }

  function selectEnvironment(slug) {
    const clean = slug.trim().toLowerCase();
    if (!clean) return;
    setEnvInput(clean);
    setEnvironment(clean);
    setActiveTab(0);
  }

  function jumpToPathOwner(repoTarget) {
    setPathInput(repoTarget);
    setTargetPath(repoTarget);
    setActiveTab(3);
  }

  const discoveredEnvs = envOverview.data?.environments?.map(item => item.environment) ?? ['production', 'staging'];

  return <Stack space="space.250">
    <Stack space="space.100">
      <Inline space="space.150" alignBlock="center" shouldWrap>
        <Heading size="large">Change Radar</Heading>
        <Button appearance="primary" isDisabled={!context || openingRovo} onClick={openRovoAgent}>
          Ask Change Radar AI
        </Button>
        <Lozenge appearance="inprogress">Jira + Atlassian MCP</Lozenge>
        <Button appearance="subtle" onClick={() => setRevision(r => r + 1)}>Refresh data</Button>
      </Inline>
      {rovoError && <SectionMessage appearance="warning" title={rovoError} />}
      <Text>
        Compare environment deployment baselines, inspect evidence-backed release risk and blockers, draft release notes, and find code-path reviewers—using the exact same read-only logic exposed to Rovo Studio and external MCP coding agents.
      </Text>
      {rulesQuery.data && (
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Lozenge>Policy: large diff &gt;= {rulesQuery.data.largeDiffLines} lines (+2)</Lozenge>
          <Lozenge>{rulesQuery.data.patterns.length} sensitive path globs (+3)</Lozenge>
          <Lozenge>{rulesQuery.data.testPatterns.length} test path globs (+2 if absent)</Lozenge>
          <Lozenge>0 Jira links (+2)</Lozenge>
        </Inline>
      )}
    </Stack>

    <Tabs id="change-radar-tabs" selected={activeTab} onChange={index => setActiveTab(index)}>
      <TabList>
        <Tab>Environment Drift</Tab>
        <Tab>Release Readiness</Tab>
        <Tab>Release Notes Draft</Tab>
        <Tab>Who to Ask</Tab>
      </TabList>

      <TabPanel>
        <Box paddingBlockStart="space.200">
          <Stack space="space.200">
            <EnvironmentComparison
              result={envOverview}
              activeEnv={environment}
              onSelectEnv={selectEnvironment}
            />
            <Stack space="space.100">
              <Heading size="medium">Changes since last successful deployment</Heading>
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Text>Quick switch:</Text>
                <ButtonGroup>
                  {discoveredEnvs.map(slug => (
                    <Button
                      key={slug}
                      appearance={slug === environment ? 'primary' : 'default'}
                      onClick={() => selectEnvironment(slug)}
                    >
                      {slug}
                    </Button>
                  ))}
                </ButtonGroup>
              </Inline>
              <Label labelFor="environment">Custom environment slug</Label>
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Textfield
                  id="environment"
                  value={envInput}
                  onChange={event => setEnvInput(event.target.value)}
                />
                <Button
                  appearance="primary"
                  isDisabled={!envInput.trim()}
                  onClick={() => selectEnvironment(envInput)}
                >
                  Check deployment
                </Button>
              </Inline>
            </Stack>
            <DeploymentView result={deployment} onAskPath={jumpToPathOwner} />
          </Stack>
        </Box>
      </TabPanel>

      <TabPanel>
        <Box paddingBlockStart="space.200">
          <Stack space="space.150">
            <Heading size="medium">Release readiness &amp; risk review</Heading>
            {versions.loading && <Spinner />}
            {versions.error && <SectionMessage appearance="error" title={versions.error} />}
            {versions.options?.length > 0 && <>
              <Label labelFor="release">Fix version</Label>
              <Select inputId="release" options={versions.options} value={version} onChange={setVersion} />
              <ReleaseView result={release} onAskPath={jumpToPathOwner} />
            </>}
            {versions.options?.length === 0 && (
              <SectionMessage appearance="information" title="No Jira versions in this project yet">
                <Text>Create a Jira Fix Version (or run npm run seed on a demo project) to inspect release issues, blockers, and risk scores.</Text>
              </SectionMessage>
            )}
          </Stack>
        </Box>
      </TabPanel>

      <TabPanel>
        <Box paddingBlockStart="space.200">
          <Stack space="space.150">
            <Heading size="medium">Release notes draft</Heading>
            {versions.loading && <Spinner />}
            {versions.error && <SectionMessage appearance="error" title={versions.error} />}
            {versions.options?.length > 0 && <>
              <Label labelFor="notes-release">Fix version</Label>
              <Select inputId="notes-release" options={versions.options} value={version} onChange={setVersion} />
              <NotesView result={notes} />
            </>}
            {versions.options?.length === 0 && (
              <Text>Create a Jira Fix Version to generate grouped release notes.</Text>
            )}
          </Stack>
        </Box>
      </TabPanel>

      <TabPanel>
        <Box paddingBlockStart="space.200">
          <Stack space="space.150">
            <Heading size="medium">Who to ask about a repository path</Heading>
            <Text>
              Find suggested reviewers from recorded change authors or Jira issue assignees who recently worked under a file or directory.
            </Text>
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Text>Examples:</Text>
              <ButtonGroup>
                {['db/migrations', 'infra', 'contracts', 'checkout'].map(sample => (
                  <Button
                    key={sample}
                    appearance={targetPath === sample ? 'primary' : 'default'}
                    onClick={() => { setPathInput(sample); setTargetPath(sample); }}
                  >
                    {sample}
                  </Button>
                ))}
              </ButtonGroup>
            </Inline>
            <Label labelFor="repo-path">Repository-relative file or directory</Label>
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Textfield
                id="repo-path"
                value={pathInput}
                onChange={event => setPathInput(event.target.value)}
              />
              <Button
                appearance="primary"
                isDisabled={!pathInput.trim()}
                onClick={() => setTargetPath(pathInput.trim())}
              >
                Find contacts
              </Button>
            </Inline>
            <ContactsView result={contacts} />
          </Stack>
        </Box>
      </TabPanel>
    </Tabs>
  </Stack>;
}

ForgeReconciler.render(<App />);
