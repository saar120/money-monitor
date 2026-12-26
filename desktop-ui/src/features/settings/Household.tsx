import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { accountQueries } from '@/api/accounts';
import { categoryQueries } from '@/api/categories';
import { ApiError } from '@/api/errors';
import {
  memberQueries,
  createMember,
  updateMember,
  deleteMember,
  type Member,
} from '@/api/members';
import {
  ownershipQueries,
  applyOwnershipRules,
  createOwnershipRule,
  updateOwnershipRule,
  deleteOwnershipRule,
  type OwnershipRule,
} from '@/api/ownership';
import { useText } from '@/i18n/text';
import { GroupedRows, GroupRow } from '@/ui/GroupedRows';
import { Button } from '@/ui/Button';
import { Switch } from '@/ui/Switch';
import { TextField } from '@/ui/TextField';
import { Section } from '@/ui/Section';
import { Failure, Pick } from './controls';
import { texts } from './texts';
const own = { showsOwnError: true };
export function Household() {
  const t = useText(texts);
  const { data: members } = useSuspenseQuery(memberQueries.all());
  const [name, setName] = useState('');
  const add = useMutation({
    ...createMember,
    meta: { ...own, ...createMember.meta },
    onSuccess: () => setName(''),
  });
  return (
    <>
      <GroupedRows title={t.members}>
        {members.map((member) => (
          <Person key={member.id} member={member} />
        ))}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim() && !add.isPending) add.mutate({ name: name.trim() });
          }}
        >
          <GroupRow
            label={
              <TextField
                id="new-member"
                maxLength={100}
                disabled={add.isPending}
                aria-label={t.newMember}
                placeholder={t.newMember}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            }
            trailing={
              <Button type="submit" busy={add.isPending} disabled={!name.trim()}>
                {t.add}
              </Button>
            }
          />
          {add.isError && <Failure />}
        </form>
      </GroupedRows>
      <Section loading={<div className="h-96 animate-pulse rounded-card bg-fill" />}>
        <Rules members={members} />
      </Section>
    </>
  );
}
function Person({ member }: { member: Member }) {
  const t = useText(texts);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(member.name);
  const update = useMutation({
    ...updateMember,
    meta: { ...own, ...updateMember.meta },
    onSuccess: () => setEditing(false),
  });
  const remove = useMutation({ ...deleteMember, meta: { ...own, ...deleteMember.meta } });
  const busy = update.isPending || remove.isPending;
  const status = remove.error instanceof ApiError ? remove.error.status : undefined;
  return (
    <div data-member={member.name} data-active={member.isActive}>
      {editing ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim() && !busy) update.mutate({ id: member.id, name: name.trim() });
          }}
        >
          <GroupRow
            label={
              <TextField
                id="rename"
                aria-label={t.rename}
                disabled={busy}
                value={name}
                maxLength={100}
                onChange={(event) => setName(event.target.value)}
              />
            }
            trailing={
              <>
                <Button disabled={busy} onClick={() => setEditing(false)}>
                  {t.cancel}
                </Button>
                <Button type="submit" disabled={!name.trim()} busy={busy}>
                  {t.save}
                </Button>
              </>
            }
          />
        </form>
      ) : (
        <GroupRow
          label={<bdi>{member.name}</bdi>}
          description={!member.isActive && t.inactive}
          trailing={
            <>
              <Button
                disabled={busy}
                onClick={() => {
                  setName(member.name);
                  setEditing(true);
                }}
              >
                {t.rename}
              </Button>
              {member.isActive ? (
                <Button variant="critical" disabled={busy} onClick={() => remove.mutate(member.id)}>
                  {t.remove}
                </Button>
              ) : (
                <Button
                  disabled={busy}
                  onClick={() => update.mutate({ id: member.id, isActive: true })}
                >
                  {t.activate}
                </Button>
              )}
            </>
          }
        />
      )}
      {(update.isError || remove.isError) && (
        <Failure message={status === 409 ? t.move : status === 400 ? t.last : t.error} />
      )}
    </div>
  );
}
function Rules({ members }: { members: Member[] }) {
  const t = useText(texts);
  const { data: rules } = useSuspenseQuery(ownershipQueries.rules());
  const { data: accounts } = useSuspenseQuery(accountQueries.all());
  const { data: categories } = useSuspenseQuery(categoryQueries.all());
  const [editing, setEditing] = useState<OwnershipRule>();
  const [adding, setAdding] = useState(false);
  const apply = useMutation({
    ...applyOwnershipRules,
    meta: { ...own, ...applyOwnershipRules.meta },
  });
  function reset() {
    setEditing(undefined);
    setAdding(false);
    apply.reset();
  }
  const create = useMutation({
    ...createOwnershipRule,
    meta: { ...own, ...createOwnershipRule.meta },
    onSuccess: reset,
  });
  const update = useMutation({
    ...updateOwnershipRule,
    meta: { ...own, ...updateOwnershipRule.meta },
  });
  const remove = useMutation({
    ...deleteOwnershipRule,
    meta: { ...own, ...deleteOwnershipRule.meta },
  });
  const busy = create.isPending || update.isPending || remove.isPending || apply.isPending;
  const people = members
    .filter((member) => member.isActive)
    .map((member) => [String(member.id), member.name]);
  const memberName = (id: number | null) => members.find((member) => member.id === id)?.name;
  return (
    <>
      <GroupedRows title={t.rules}>
        {rules.map((rule) => (
          <div key={rule.id} data-rule={rule.name} data-enabled={rule.enabled}>
            <GroupRow
              label={<bdi>{rule.name}</bdi>}
              description={`${[accounts.find((item) => item.id === rule.accountId)?.displayName, memberName(rule.accountMemberId), rule.descriptionContains, rule.categoryName, rule.minAmount, rule.maxAmount].filter((value) => value != null).join(' · ')} → ${memberName(rule.targetOwnerMemberId) ?? (rule.targetOwnerType === 'shared' ? t.shared : t.unassigned)}`}
              trailing={
                <>
                  <Switch
                    label={rule.name}
                    disabled={busy}
                    checked={rule.enabled}
                    onChange={(enabled) =>
                      update.mutate({ id: rule.id, enabled }, { onSuccess: () => apply.reset() })
                    }
                  />
                  <Button disabled={busy} onClick={() => setEditing(rule)}>
                    {t.edit}
                  </Button>
                  <Button
                    variant="critical"
                    disabled={busy}
                    onClick={() =>
                      remove.mutate(rule.id, {
                        onSuccess: () => {
                          if (editing?.id === rule.id) reset();
                          apply.reset();
                        },
                      })
                    }
                  >
                    {t.remove}
                  </Button>
                </>
              }
            />
            {((update.isError && update.variables.id === rule.id && editing?.id !== rule.id) ||
              (remove.isError && remove.variables === rule.id)) && <Failure />}
          </div>
        ))}
        <GroupRow
          label={
            apply.data ? (
              <span id="applied" data-count={apply.data.updated}>
                {apply.data.updated} {t.updated}
              </span>
            ) : (
              t.rules
            )
          }
          trailing={
            <div className="flex gap-2">
              <Button disabled={busy || adding || Boolean(editing)} onClick={() => setAdding(true)}>
                {t.addRule}
              </Button>
              <Button id="apply" disabled={busy} onClick={() => apply.mutate({})}>
                {t.apply}
              </Button>
            </div>
          }
        />
        {apply.isError && <Failure />}
      </GroupedRows>
      {(adding || editing) && (
        <RuleForm
          key={editing?.id ?? 'new'}
          rule={editing}
          busy={busy}
          people={people}
          accounts={accounts.map((account) => [String(account.id), account.displayName])}
          categories={categories.map((category) => [category.name, category.label])}
          priority={Math.max(0, ...rules.map((rule) => rule.priority)) + 1}
          cancel={reset}
          submit={(input) => {
            if (editing) update.mutate({ ...input, id: editing.id }, { onSuccess: reset });
            else create.mutate(input);
          }}
        />
      )}
      {(create.isError || (update.isError && update.variables.id === editing?.id)) && <Failure />}
    </>
  );
}
function RuleForm({
  rule,
  busy,
  people,
  accounts,
  categories,
  priority,
  cancel,
  submit,
}: {
  rule?: OwnershipRule;
  busy: boolean;
  people: string[][];
  accounts: string[][];
  categories: string[][];
  priority: number;
  cancel: () => void;
  submit: (input: import('@/api/ownership').CreateOwnershipRuleInput) => void;
}) {
  const t = useText(texts);
  const [account, setAccount] = useState(String(rule?.accountId ?? ''));
  const [member, setMember] = useState(String(rule?.accountMemberId ?? ''));
  const [category, setCategory] = useState(rule?.categoryName ?? '');
  const [owner, setOwner] = useState(
    String(rule?.targetOwnerMemberId ?? rule?.targetOwnerType ?? 'shared'),
  );
  const [name, setName] = useState(rule?.name ?? '');
  return (
    <form
      id="rule-form"
      onSubmit={(event) => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        const description = values.get('description');
        const number = (key: string) => (values.get(key) ? Number(values.get(key)) : null);
        if (!busy && name.trim())
          submit({
            name: name.trim(),
            enabled: rule?.enabled ?? true,
            priority: number('priority') ?? priority,
            accountId: account ? Number(account) : null,
            accountMemberId: member ? Number(member) : null,
            categoryName: category || null,
            descriptionContains:
              typeof description === 'string' ? description.trim() || null : null,
            minAmount: number('min'),
            maxAmount: number('max'),
            targetOwnerType: owner === 'shared' || owner === 'unassigned' ? owner : 'member',
            targetOwnerMemberId: Number(owner) || null,
          });
      }}
    >
      <fieldset disabled={busy}>
        <GroupedRows>
          <GroupRow
            label={t.rule}
            trailing={
              <TextField
                id="rule-name"
                aria-label={t.rule}
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            }
          />
          <GroupRow
            label={t.contains}
            trailing={
              <TextField
                name="description"
                aria-label={t.contains}
                maxLength={200}
                defaultValue={rule?.descriptionContains ?? ''}
              />
            }
          />
          <Pick
            id="rule-account"
            label={t.accountLabel}
            value={account}
            onChange={setAccount}
            options={[['', t.account], ...accounts]}
          />
          <Pick
            id="rule-member"
            label={t.memberLabel}
            value={member}
            onChange={setMember}
            options={[['', t.member], ...people]}
          />
          <Pick
            id="rule-category"
            label={t.categoryLabel}
            value={category}
            onChange={setCategory}
            options={[['', t.category], ...categories]}
          />
          <Pick
            id="rule-owner"
            label={t.owner}
            value={owner}
            onChange={setOwner}
            options={[['shared', t.shared], ['unassigned', t.unassigned], ...people]}
          />
          <GroupRow
            label={t.priority}
            trailing={
              <TextField
                type="number"
                name="priority"
                aria-label={t.priority}
                defaultValue={rule?.priority ?? priority}
              />
            }
          />
          <GroupRow
            label={t.minimum}
            trailing={
              <TextField
                type="number"
                step="any"
                name="min"
                aria-label={t.minimum}
                defaultValue={rule?.minAmount ?? ''}
              />
            }
          />
          <GroupRow
            label={t.maximum}
            trailing={
              <TextField
                type="number"
                step="any"
                name="max"
                aria-label={t.maximum}
                defaultValue={rule?.maxAmount ?? ''}
              />
            }
          />
          <GroupRow
            label=""
            trailing={
              <>
                <Button disabled={busy} onClick={cancel}>
                  {t.cancel}
                </Button>
                <Button type="submit" disabled={!name.trim()}>
                  {t.save}
                </Button>
              </>
            }
          />
        </GroupedRows>
      </fieldset>
    </form>
  );
}
