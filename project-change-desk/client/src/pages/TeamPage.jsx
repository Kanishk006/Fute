// /team (admins only): assign people in the organisation to departments.
// Departments decide who is notified when a change is approved. Roles are
// shown but cannot be changed here (by design, see docs/DEPARTMENTS.md).
import { useState } from 'react';
import { useAuth } from '../context/useAuth.js';
import { useToast } from '../context/useToast.js';
import useAsync from '../hooks/useAsync.js';
import { listUsers, setUserDepartment } from '../services/userService.js';
import PageHeader from '../components/ui/PageHeader.jsx';
import Button from '../components/ui/Button.jsx';
import Badge, { RoleBadge } from '../components/ui/Badge.jsx';
import { Alert, EmptyState, ErrorState, LoadingState } from '../components/ui/States.jsx';
import { DEPARTMENTS, departmentLabel, initials } from '../utils/format.js';

function MemberRow({ member, departments, onSaved }) {
  const toast = useToast();
  const [value, setValue] = useState(member.department ?? '');
  const [saving, setSaving] = useState(false);
  const dirty = (member.department ?? '') !== value;
  const selectId = `dept-${member.id}`;

  async function save() {
    setSaving(true);
    try {
      const updated = await setUserDepartment(member.id, value || null);
      onSaved(updated);
      toast.success('Department updated', `${updated.name} → ${departmentLabel(updated.department)}`);
    } catch (err) {
      toast.error('Could not update department', err.details?.[0]?.message || err.message);
      setValue(member.department ?? '');
    } finally {
      setSaving(false);
    }
  }

  return (
    <tr>
      <td data-label="Person">
        <div className="person">
          <span className="avatar avatar--sm" aria-hidden="true">
            {initials(member.name)}
          </span>
          <div style={{ minWidth: 0 }}>
            <div className="table__primary">{member.name}</div>
            <div className="table__secondary">{member.email}</div>
          </div>
        </div>
      </td>
      <td data-label="Role">
        <RoleBadge role={member.role} />
      </td>
      <td data-label="Department">
        <div className="dept-editor">
          <label htmlFor={selectId} className="sr-only">
            Department for {member.name}
          </label>
          <select id={selectId} className="select select--sm" value={value} onChange={(e) => setValue(e.target.value)} disabled={saving}>
            <option value="">Unassigned</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <Button size="sm" variant={dirty ? 'primary' : 'secondary'} onClick={save} loading={saving} disabled={!dirty} aria-label={`Save department for ${member.name}`}>
            Save
          </Button>
        </div>
      </td>
    </tr>
  );
}

export default function TeamPage() {
  const { user } = useAuth();
  const result = useAsync(() => listUsers(), []);
  const members = result.data?.users ?? [];
  const departments = result.data?.departments ?? DEPARTMENTS;

  const coverage = departments.map((d) => ({ department: d, count: members.filter((m) => m.department === d).length }));
  const unassigned = members.filter((m) => !m.department).length;

  function onSaved(updated) {
    result.setData((d) => ({ ...d, users: d.users.map((u) => (u.id === updated.id ? updated : u)) }));
  }

  return (
    <>
      <PageHeader
        title="Team"
        description={`Assign people in ${user.organisation.name} to departments. When a change is approved, everyone in an affected department is notified.`}
      />

      <div className="stack stack--lg">
        <Alert tone="info">
          Only departments can be changed here. Roles and organisations can't be edited in the app, and admin accounts are created by a server-side
          script.
        </Alert>

        {result.status === 'ready' && (
          <section className="panel" aria-labelledby="coverage-title">
            <div className="panel__header">
              <div>
                <h2 id="coverage-title" className="panel__title">
                  Department coverage
                </h2>
                <p className="panel__subtitle">Departments with no members won't receive approval notifications.</p>
              </div>
            </div>
            <div className="panel__body">
              <ul className="coverage">
                {coverage.map((c) => (
                  <li key={c.department} className={`coverage__item${c.count === 0 ? ' coverage__item--empty' : ''}`}>
                    <span className="coverage__name">{c.department}</span>
                    <span className="coverage__count">{c.count === 0 ? 'No members' : `${c.count} member${c.count === 1 ? '' : 's'}`}</span>
                  </li>
                ))}
                <li className="coverage__item coverage__item--muted">
                  <span className="coverage__name">Unassigned</span>
                  <span className="coverage__count">{unassigned}</span>
                </li>
              </ul>
            </div>
          </section>
        )}

        <section className="panel" aria-labelledby="members-title">
          <div className="panel__header">
            <div>
              <h2 id="members-title" className="panel__title">
                Members
              </h2>
              <p className="panel__subtitle">
                {result.status === 'ready' ? `${members.length} people` : 'People in your organisation'}
              </p>
            </div>
            {result.status === 'ready' && unassigned > 0 && <Badge tone="warning">{unassigned} unassigned</Badge>}
          </div>
          {result.status === 'loading' && <LoadingState label="Loading members…" />}
          {result.status === 'error' && <ErrorState message={result.error} onRetry={result.reload} />}
          {result.status === 'ready' && members.length === 0 && <EmptyState icon="users" title="No members" />}
          {result.status === 'ready' && members.length > 0 && (
            <div className="table-wrap">
              <table className="table table--stack">
                <caption className="sr-only">Members and their departments</caption>
                <thead>
                  <tr>
                    <th scope="col">Person</th>
                    <th scope="col">Role</th>
                    <th scope="col">Department</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => (
                    <MemberRow key={m.id} member={m} departments={departments} onSaved={onSaved} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
