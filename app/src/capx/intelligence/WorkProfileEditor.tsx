import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { redactKnownPatterns } from '../../../../scripts/capx/intelligence/redaction.mjs';
import { VoiceTranscript } from '../experience/VoiceTranscript';
import type { Api, Role, WorkProfile } from './types';
import { Feedback, SectionHeading } from './ui';

export interface WorkProfileInput {
  title: string;
  companyName: string;
  orgId: string;
  source: string;
  workProfile: WorkProfile;
}

type ProfileKey = keyof WorkProfile;
const fields: { id: ProfileKey; title: string; help: string }[] = [
  { id: 'tickets', title: 'First 30 days', help: 'Add three to five tickets, one per line.' },
  { id: 'stack', title: 'Stack manifest', help: 'Paste sanitized package, requirements or OpenAPI metadata.' },
  { id: 'scarNotes', title: 'Anonymized work examples', help: 'Summarize review comments or incidents without names or proprietary code.' },
  { id: 'invariants', title: 'Non-negotiable invariants', help: 'What must stay true when a workflow fails or retries?' },
  { id: 'workflows', title: 'Workflow and review', help: 'Describe tickets, pull requests and what gets reviewed.' },
  { id: 'aiPolicy', title: 'AI context and policy', help: 'Describe what can be sent to an assistant.' },
  { id: 'rubric', title: 'Human review rubric', help: 'Add three to four criteria, one per line.' },
];

const maxManifestBytes = 24_000;
function splitLines(value: string) { return value.split(/\r?\n/).map(line => line.trim()).filter(Boolean); }

export function WorkProfileEditor({ api, role, organizations, onSave, onClose, saving, cloning = false }: {
  api: Api;
  role?: Role;
  organizations: string[];
  saving: boolean;
  cloning?: boolean;
  onSave: (input: WorkProfileInput) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(role?.title ?? '');
  const [company, setCompany] = useState(role?.companyName ?? '');
  const [orgId, setOrgId] = useState(role?.orgId ?? organizations[0] ?? '');
  const [source, setSource] = useState(role?.jobDescription ?? role?.source ?? role?.sanitizedSource ?? role?.sourceText ?? '');
  const [profile, setProfile] = useState(() => Object.fromEntries(fields.map(({ id }) => [id, role?.workProfile?.[id]?.join('\n') ?? ''])) as Record<ProfileKey, string>);
  const [fileError, setFileError] = useState('');
  const redactedSource = redactKnownPatterns(source);
  const redactedInputs = fields.map(({ id }) => ({ id, ...redactKnownPatterns(profile[id]) }));
  const redactedTitle = redactKnownPatterns(title);
  const redactedCompany = redactKnownPatterns(company);
  const warningCount = redactedSource.redactions.length + redactedTitle.redactions.length + redactedCompany.redactions.length
    + redactedInputs.reduce((sum, value) => sum + value.redactions.length, 0);

  async function readManifest(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setFileError('');
    if (file.size > maxManifestBytes || !/\.(?:json|ya?ml|txt|toml)$/i.test(file.name)) {
      setFileError('Choose a JSON, YAML, TOML or text manifest under 24 KB.');
      return;
    }
    try {
      const raw = await file.text();
      if (!raw.trim()) {
        setFileError('The selected manifest is empty.');
        return;
      }
      setProfile(old => ({ ...old, stack: raw }));
    } catch {
      setFileError('The manifest could not be read. Paste its sanitized metadata instead.');
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!orgId || warningCount && (!redactedTitle.sourceText.trim() || !redactedCompany.sourceText.trim())) return;
    onSave({
      title: redactedTitle.sourceText.trim(),
      companyName: redactedCompany.sourceText.trim(),
      orgId,
      source: redactedSource.sourceText,
      workProfile: Object.fromEntries(redactedInputs.map(field => [field.id, splitLines(field.sourceText)])) as unknown as WorkProfile,
    });
  }

  return <section className="ci-region ci-editor" aria-label="Editable work profile">
    <SectionHeading title={cloning ? 'Clone work profile' : role ? 'Edit work profile' : 'New work profile'}
      detail="Start with the work a new hire will do. The compiler links your examples to the capability registry." />
    <form onSubmit={submit}>
      <div className="ci-editor-grid">
        <label>Role title<input required maxLength={100} value={title} onChange={event => setTitle(event.target.value)} /></label>
        <label>Company name<input required maxLength={100} readOnly={Boolean(role && !cloning)} value={company} onChange={event => setCompany(event.target.value)} /></label>
        {organizations.length > 1 && <label>Organization<select value={orgId} required disabled={Boolean(role && !cloning)} onChange={event => setOrgId(event.target.value)}>
          {organizations.map(id => <option key={id} value={id}>{id}</option>)}
        </select></label>}
        <label className="ci-field-wide">Job description<textarea rows={7} maxLength={24_000} required value={source} onChange={event => setSource(event.target.value)} />
          <small>Paste role text. For a posting URL, copy the relevant text yourself. The compiler does not fetch websites.</small>
        </label>
        <VoiceTranscript className="ci-field-wide" api={api} key={orgId} orgId={orgId} path="/employer/work-profile/transcribe"
          useLabel="Add to the job description" disabled={saving || !orgId} onUse={result => setSource(old =>
            [old.trimEnd(), redactKnownPatterns(result.text).sourceText].filter(Boolean).join('\n\n').slice(0, 24_000))} />
        {fields.map(field => <div className="ci-profile-field" key={field.id}>
          <label>{field.title}<textarea rows={3} maxLength={maxManifestBytes} value={profile[field.id]} onChange={event => setProfile(old => ({ ...old, [field.id]: event.target.value }))} /><small>{field.help}</small></label>
          {field.id === 'stack' && <label className="ci-file">Read manifest locally <input type="file" accept=".json,.yaml,.yml,.txt,.toml" onChange={readManifest} /></label>}
        </div>)}
      </div>
      {fileError && <Feedback error>{fileError}</Feedback>}
      {warningCount > 0 && <Feedback>{warningCount} known {warningCount === 1 ? 'pattern will' : 'patterns will'} be redacted locally before saving. Review the input for confidential information.</Feedback>}
      {!orgId && <Feedback error>Your account needs an organization membership to create a work profile.</Feedback>}
      <div className="ci-actions ci-editor-actions">
        <button type="submit" className="ci-primary" disabled={saving || !orgId}>{saving ? 'Saving…' : role && !cloning ? 'Save and compile' : 'Create draft'}</button>
        <button type="button" className="ci-secondary" onClick={onClose} disabled={saving}>Cancel</button>
      </div>
    </form>
  </section>;
}
