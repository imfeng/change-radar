import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, Heading, Label, SectionMessage, Spinner, Stack, Text, TextArea, Textfield
} from '@forge/react';
import { invoke } from '@forge/bridge';

function editFormat(rules) {
  return { patterns: rules.patterns.join('\n'), testPatterns: rules.testPatterns.join('\n'), largeDiffLines: String(rules.largeDiffLines) };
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
      setState({ saved: true });
    } catch (error) {
      setState({ error: error.message });
    }
  }

  return <Stack space="space.200">
    <Heading size="large">Change Radar Settings</Heading>
    <Text>Rules apply to every project on this Jira installation and to all Change Radar tools.</Text>
    {state.loading && <Spinner />}
    {state.error && <SectionMessage appearance="error" title={state.error} />}
    {state.saved && <SectionMessage appearance="success" title="Risk rules saved" />}
    {form && <>
      <Stack space="space.050">
        <Label labelFor="risk-patterns">Sensitive paths</Label>
        <Text>Use one repository-relative glob per line. A matching change scores 3 points.</Text>
        <TextArea id="risk-patterns" value={form.patterns} isDisabled={state.saving} onChange={change('patterns')} />
      </Stack>
      <Stack space="space.050">
        <Label labelFor="test-patterns">Test paths</Label>
        <Text>A complete changed-file list with no matching test path scores 2 points.</Text>
        <TextArea id="test-patterns" value={form.testPatterns} isDisabled={state.saving} onChange={change('testPatterns')} />
      </Stack>
      <Stack space="space.050">
        <Label labelFor="diff-threshold">Large diff threshold</Label>
        <Text>A diff at or above this many added and removed lines scores 2 points.</Text>
        <Textfield id="diff-threshold" type="number" value={form.largeDiffLines} isDisabled={state.saving} onChange={change('largeDiffLines')} />
      </Stack>
      <Button appearance="primary" isDisabled={state.saving} onClick={save}>{state.saving ? 'Saving…' : 'Save risk rules'}</Button>
    </>}
  </Stack>;
}

ForgeReconciler.render(<App />);
