import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, ButtonGroup, Code, CodeBlock, DynamicTable, Heading, Inline,
  Label, Link, Lozenge, SectionMessage, Select, Spinner, Stack, Tab, TabList,
  TabPanel, Tabs, Text, Textfield, useProductContext, xcss
} from '@forge/react';
import { invoke, rovo } from '@forge/bridge';

function useRadarQuery(name, payload, enabled, revision) {
  const serialized = JSON.stringify(payload ?? {});
  const [result, setResult] = useState({});
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    invoke(name, JSON.parse(serialized)).then(
      data => { if (active) setResult({ data, serialized, revision }); },
      error => { if (active) setResult({ error: error.message, serialized, revision }); }
    );
    return () => { active = false; };
  }, [name, serialized, enabled, revision]);
  if (!enabled) return {};
  return result.serialized === serialized && result.revision === revision ? result : { loading: true };
}

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC'
});

function readableTime(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? `${dateFormat.format(time)} UTC` : 'Time unknown';
}

const bannerStyle = xcss({ borderRadius: 'radius.large' });
const factStyle = xcss({
  flexGrow: 1, width: '0', minWidth: '168px', borderRadius: 'radius.medium',
  borderColor: 'color.border', borderStyle: 'solid', borderWidth: 'border.width'
});

function Fact({ label, value, note }) {
  return <Box padding="space.200" xcss={factStyle}>
    <Stack space="space.075">
      <Text color="color.text.subtle" weight="medium">{label}</Text>
      <Heading size="medium">{value}</Heading>
      {note && <Text size="small" color="color.text.subtle">{note}</Text>}
    </Stack>
  </Box>;
}

function releaseAnswer(data, deploy, versions, loading, error) {
  const total = data?.blockers.total;
  const lastAttempt = deploy?.ignoredFailedDeployments.items[0];
  if (total > 0) {
    const retry = lastAttempt && lastAttempt.release === data.version.name && ['failed', 'rolled_back'].includes(lastAttempt.state);
    const action = data.version.released ? 'Review the release' : retry ? 'Hold the retry' : 'Hold the release';
    const count = data.partial ? `at least ${total}` : total;
    const unknown = data.blockers.items.some(item => item.status === 'Unknown');
    const noun = unknown ? (total === 1 ? 'item to check' : 'items to check') : (total === 1 ? 'open blocker' : 'open blockers');
    return { title: `${action} · ${count} ${noun}`, color: data.version.released ? 'color.background.warning' : 'color.background.danger' };
  }
  const check = title => ({ title, color: 'color.background.warning' });
  if (loading) return { title: 'Checking Jira…', color: 'color.background.information' };
  if (error) return check('Could not load all Jira records');
  if (!versions.options?.length) return check('No Jira versions recorded');
  if (!data) return check('Choose a Jira version to check blockers');
  if (data.partial || deploy?.partial) return check('Check the remaining Jira records');
  if (!data.coverage.scanned) return check('No issues recorded for this version');
  if (!deploy?.baseline) return check('No successful deployment recorded');
  if (lastAttempt) return check('Check the latest rollout before retrying');
  if (data.risky.total) return check('Review the flagged changes');
  if (data.coverage.incompleteRiskEvidence || deploy.unknownMergeTime.total) return check('Some change details are missing');
  return { title: 'No open blockers found in Jira', color: 'color.background.information' };
}

function ReleaseSummary({ version, versions, release, environment, deployment, children }) {
  const data = version && !versions.error && !versions.loading ? release.data : null;
  const deploy = deployment.data;
  const loading = versions.loading || release.loading || deployment.loading;
  const error = versions.error || release.error || deployment.error;
  const blocker = data?.blockers.items[0];
  const focus = blocker || data?.risky.items[0];
  const change = focus && [...data.risky.items, ...data.issues.items].find(row => row.key === focus.key);
  const contact = change?.author || focus?.assignee;
  const baseline = deploy?.baseline;
  const merges = deploy?.changes.total;
  const latest = deploy?.ignoredFailedDeployments.items[0];
  const pending = deployment.loading ? 'Checking…' : 'Unknown';
  const { title, color } = releaseAnswer(data, deploy, versions, loading, error);

  return <Stack space="space.150">
    <Box backgroundColor={color} padding="space.250" xcss={bannerStyle} role="status">
      <Inline alignBlock="center" spread="space-between" space="space.200" shouldWrap>
        <Box xcss={xcss({ flexGrow: 1, width: '0', minWidth: '260px' })}>
          <Stack space="space.100">
            <Text weight="medium">{['Change Radar', environment, version?.name].filter(Boolean).join(' · ')}</Text>
            <Heading size="xlarge">{title}</Heading>
            {focus && <Inline space="space.100" alignBlock="center" shouldWrap>
              <Link href={focus.href}>{focus.key}</Link>
              <Text maxLines={1}>{focus.summary}</Text>
            </Inline>}
          </Stack>
        </Box>
        {children}
      </Inline>
    </Box>
    <Inline space="space.150" alignBlock="stretch" shouldWrap>
      <Fact label={deploy?.baselinePartial ? 'Recorded success' : 'Last success'}
        value={baseline ? baseline.release || baseline.key : deploy ? 'None recorded' : pending}
        note={latest ? `${latest.release || latest.key} · ${latest.state.replaceAll('_', ' ')}` : null} />
      <Fact label="Changes since then"
        value={baseline ? `${merges} recorded ${merges === 1 ? 'merge' : 'merges'}` : pending}
        note={deploy?.partial ? 'Partial Jira records' : deploy?.unknownMergeTime.total ? 'Some merge times are unknown' : null} />
      <Fact label="Who to ask" value={contact || (versions.loading || release.loading ? 'Checking…' : data ? 'No contact recorded' : 'Unknown')}
        note={contact ? `${change?.author ? 'Change author' : 'Assignee'} · ${focus.key}` : null} />
    </Inline>
  </Stack>;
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
                    {issue.mergeTime && <Text>Merged: {readableTime(issue.mergeTime)}</Text>}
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
              <Text>{readableTime(item.baseline.deployedAt)}</Text>
            </Stack> : <Lozenge>No successful baseline</Lozenge>
          },
          {
            key: `${item.environment}-failed`,
            content: item.latestFailed ? <Stack space="space.050">
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Lozenge appearance="removed">{item.ignoredFailedCount} ignored ({item.latestFailed.state})</Lozenge>
                <Link href={item.latestFailed.href}>{item.latestFailed.key}</Link>
              </Inline>
              <Text>{item.latestFailed.release ?? item.environment} · {readableTime(item.latestFailed.deployedAt)}</Text>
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
              <Text>{item.release ?? item.environment} · {readableTime(item.deployedAt)}</Text>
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
        <Text>{baseline.release ?? baseline.environment} · {readableTime(baseline.deployedAt)}</Text>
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
      appearance={data.blockers.total ? 'error' : 'information'}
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
                <Text>{person.latestMerge ? readableTime(person.latestMerge) : 'Merge timestamp unknown'}</Text>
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
  const [showDetails, setShowDetails] = useState(false);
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
    let active = true;
    setVersions({ loading: true });
    invoke('versions').then(items => {
      if (!active) return;
      const options = [...items]
        .sort((a, b) => Number(a.released) - Number(b.released))
        .map(item => ({
          label: `${item.name} (${item.released ? 'Released' : 'Unreleased'})`,
          name: item.name,
          value: item.id
        }));
      setVersions({ options });
      setVersion(current => options.find(item => item.value === current?.value) ?? options[0] ?? null);
    }, error => { if (active) setVersions({ error: error.message }); });
    return () => { active = false; };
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
        ? `Can we retry release ${versionName} ${project}? What blocks it, what changed since ${environment} last succeeded, and who should we ask? Cite the Jira keys.`
        : `What changed since ${environment} last succeeded ${project}? Ask me which Jira version to check for blockers. Cite the Jira keys.`;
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

  return <Stack space="space.150">
    <ReleaseSummary version={version} versions={versions} release={release} environment={environment} deployment={deployment}>
      <Stack space="space.075" alignInline="center">
        <Button appearance="primary" isDisabled={!context || openingRovo} onClick={openRovoAgent}>
          Ask Change Radar AI
        </Button>
        <Text size="small">AI answers from Jira records. You decide.</Text>
      </Stack>
    </ReleaseSummary>
    {rovoError && <SectionMessage appearance="warning" title={rovoError} />}
    <Inline space="space.100" alignBlock="center" spread="space-between" shouldWrap>
      <Button onClick={() => setShowDetails(open => !open)}>{showDetails ? 'Hide details' : 'View details'}</Button>
      <Button appearance="subtle" onClick={() => setRevision(r => r + 1)}>Refresh data</Button>
    </Inline>

    {showDetails && <Tabs id="change-radar-tabs" selected={activeTab} onChange={index => setActiveTab(index)}>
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
                      isSelected={slug === environment}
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
              {rulesQuery.data && (
                <Inline space="space.100" alignBlock="center" shouldWrap>
                  <Lozenge>Policy: large diff &gt;= {rulesQuery.data.largeDiffLines} lines (+2)</Lozenge>
                  <Lozenge>{rulesQuery.data.patterns.length} sensitive path globs (+3)</Lozenge>
                  <Lozenge>{rulesQuery.data.testPatterns.length} test path globs (+2 if absent)</Lozenge>
                  <Lozenge>0 Jira links (+2)</Lozenge>
                </Inline>
              )}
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
                    isSelected={targetPath === sample}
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
    </Tabs>}
  </Stack>;
}

ForgeReconciler.render(<App />);
