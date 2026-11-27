import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button, Field, Input } from '@/components/ui/primitives';
import { useClientAreaApi } from '../hooks';
import { Card, ErrorNotice, Notice, PageHeader, SectionTitle } from '../components/ui';

/** Sign-in security: the password, and how to react when something looks wrong. */
export default function SecurityPage() {
  return (
    <>
      <PageHeader
        title="Security"
        description="How you sign in, and what to do if something looks wrong."
      />
      <div className="space-y-6">
        <PasswordForm />
      </div>
    </>
  );
}

function PasswordForm() {
  const api = useClientAreaApi();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);
  const change = useMutation({
    mutationFn: () => api.changePassword(current, next),
    onSuccess: () => {
      setDone(true);
      setCurrent('');
      setNext('');
      setConfirm('');
    },
  });
  const mismatch = confirm !== '' && confirm !== next;
  return (
    <Card
      as="form"
      className="p-5"
      onSubmit={(event) => {
        event.preventDefault();
        setDone(false);
        if (!mismatch) change.mutate();
      }}
    >
      <SectionTitle>Change password</SectionTitle>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Current password" htmlFor="pw-current">
          <Input
            id="pw-current"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            className="h-9 text-sm"
            required
          />
        </Field>
        <Field label="New password" htmlFor="pw-new" hint="At least 8 characters.">
          <Input
            id="pw-new"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            className="h-9 text-sm"
            required
            minLength={8}
          />
        </Field>
        <Field
          label="Repeat new password"
          htmlFor="pw-confirm"
          error={mismatch ? 'The passwords do not match.' : null}
        >
          <Input
            id="pw-confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="h-9 text-sm"
            required
          />
        </Field>
      </div>
      {change.isError && <ErrorNotice error={change.error} className="mt-4" />}
      {done && (
        <Notice tone="success" className="mt-4">
          Password changed. Other sessions have been signed out.
        </Notice>
      )}
      <div className="mt-5">
        <Button type="submit" variant="primary" size="md" loading={change.isPending}>
          Change password
        </Button>
      </div>
    </Card>
  );
}
