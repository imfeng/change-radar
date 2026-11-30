import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, ButtonGroup, Heading, Inline, Label, Lozenge, SectionMessage,
  Spinner, Stack, Text, TextArea, Textfield
} from '@forge/react';
import { invoke } from '@forge/bridge';

function editFormat(rules) {
  return {
    patterns: rules.patterns.join('\n'),
    testPatterns: rules.testPatterns.join('\n'),
    largeDiffLines: String(rules.largeDiffLines)
  };
}

function App() {
  const [form, setForm] = useState();
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    invoke('rules').then(rules => {
      setForm(editFormat(rules));
      setState({});
    }, error => setState({ error: error.message }));
  }, []);

  const change = field => event => {
    setState({});
    setForm(current => ({ ...current, [field]: event.target.value }));
  };

  async function save() {
    setState({ saving: true });
    try {
      const rules = await invoke('saveRules', form);
      setForm(editFormat(rules));
      setState({ message: 'Risk rules saved. Refresh any open Change Radar project tabs or re-run MCP queries to apply.' });
    } catch (error) {
      setState({ error: error.message });
    }
  }

  async function reset() {
    setState({ saving: true });
    try {
      const rules = await invoke('resetRules');
      setForm(editFormat(rules));
      setState({ message: 'Restored default risk rules (threshold: 400 lines).' });
    } catch (error) {
      setState({ error: error.message });
    }
  }

  return <Stack space="space.200">
    <Stack space="space.050">
      <Heading size="large">Change Radar Settings</Heading>
      <Text>
        Rules are stored in installation-scoped Forge Key-Value Storage (strictly consistent on read) and govern both the Jira project view and all six Atlassian MCP / Rovo tools.
      </Text>
    </Stack>
    {state.loading && <Spinner />}
    {state.error && <SectionMessage appearance="error" title={state.error} />}
    {state.message && <SectionMessage appearance="success" title={state.message} />}
    {form && <>
      <Stack space="space.050">
        <Inline space="space.100" alignBlock="center">
          <Label labelFor="risk-patterns">Sensitive paths</Label>
          <Lozenge appearance="removed">+3 points</Lozenge>
        </Inline>
        <Text>One repository-relative glob per line (1–20 patterns). Matching files trigger the sensitive-path review signal.</Text>
        <TextArea id="risk-patterns" value={form.patterns} isDisabled={state.saving} onChange={change('patterns')} />
      </Stack>
      <Stack space="space.050">
        <Inline space="space.100" alignBlock="center">
          <Label labelFor="test-patterns">Test paths</Label>
          <Lozenge appearance="inprogress">+2 points when absent</Lozenge>
        </Inline>
        <Text>A complete changed-file list with zero matching test files triggers the missing-test signal. Missing diffs report unknown instead.</Text>
        <TextArea id="test-patterns" value={form.testPatterns} isDisabled={state.saving} onChange={change('testPatterns')} />
      </Stack>
      <Stack space="space.050">
        <Inline space="space.100" alignBlock="center">
          <Label labelFor="diff-threshold">Large diff threshold (added + deleted lines)</Label>
          <Lozenge appearance="moved">+2 points</Lozenge>
        </Inline>
        <Text>A recorded diff at or above this line count triggers the large-diff signal (1–100,000 lines).</Text>
        <Textfield id="diff-threshold" type="number" value={form.largeDiffLines} isDisabled={state.saving} onChange={change('largeDiffLines')} />
      </Stack>
      <ButtonGroup>
        <Button appearance="primary" isDisabled={state.saving} onClick={save}>
          {state.saving ? 'Saving…' : 'Save risk rules'}
        </Button>
        <Button appearance="default" isDisabled={state.saving} onClick={reset}>
          Reset to defaults
        </Button>
      </ButtonGroup>
    </>}
  </Stack>;
}

ForgeReconciler.render(<App />);
