/**
 * The payroll dialogs: add/edit an employee, give an advance, pay payslips.
 * ⚠️ COPIED verbatim to the desktop app (`src/components/payroll/`).
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Copy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AccountPicker } from "@/components/AccountPicker";
import { DateInput } from "@/components/DateInput";
import { Switch } from "@/components/ui/switch";
import { useShop } from "@/contexts/ShopContext";
import { useFormatMoney } from "@/hooks/useFormatMoney";
import { cn } from "@/lib/utils";
import { PAYSLIP_STATUS_LABELS, type EmployeeDto, type PayslipStatus } from "@/lib/payroll";
import { failure } from "@/lib/payroll";
import type { CommissionType } from "@/lib/commission";
import { SALARY_PERIODS, SALARY_PERIOD_LABELS, salaryAmountLabel, todayISO, type SalaryPeriod } from "@/lib/salary-period";
import { payrollApi } from "@/components/payroll/payroll-api";
import { PhoneInput } from "@/components/PhoneInput";

const STATUS_CLASS: Record<PayslipStatus, string> = {
  draft: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  finalized: "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400",
  paid: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
};

export function PayslipStatusBadge({ status }: { status: PayslipStatus }) {
  return (
    <Badge variant="outline" className={cn(STATUS_CLASS[status])}>
      {PAYSLIP_STATUS_LABELS[status]}
    </Badge>
  );
}

/** Anchoring a daily cycle means nothing — every day is its own period. */
function anchorHelp(period: SalaryPeriod): string | null {
  switch (period) {
    case "daily":
      return null;
    case "weekly":
    case "biweekly":
      return "Leave blank for weeks starting on Monday.";
    case "custom":
      return "Leave blank to count from Monday, 5 January 1970.";
    default:
      return "Leave blank for calendar periods starting on the 1st.";
  }
}

const NONE = "__none__";
const NEW_LOGIN = "__new__";

// ─── Employee ────────────────────────────────────────────────────────────────

interface NewLogin { name: string; username: string; password: string }

export function EmployeeDialog({
  open,
  onOpenChange,
  employee,
  prefill,
  team,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Editing this employee; absent = adding one. */
  employee?: EmployeeDto;
  /** Adding from the team: the login to link and its name. */
  prefill?: { user_id: string; name: string };
  /** Staff logins not yet linked to an employee. */
  team: Array<{ user_id: string; name: string }>;
  onSaved: () => void;
}) {
  const [login, setLogin] = useState<NewLogin | null>(null);
  useEffect(() => { if (!open) setLogin(null); }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[92vh] overflow-y-auto">
        {open && login && <NewLoginShown login={login} onDone={() => onOpenChange(false)} />}
        {open && !login && (
          <EmployeeForm
            employee={employee}
            prefill={prefill}
            team={team}
            onDone={(saved, created) => {
              // A new login's password is shown once, so the window stays open for it.
              if (created) setLogin(created);
              else onOpenChange(false);
              if (saved) onSaved();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The new login's details. The password can't be read again after this. */
function NewLoginShown({ login, onDone }: { login: NewLogin; onDone: () => void }) {
  const row = (label: string, value: string) => (
    <div className="space-y-1">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="flex items-center justify-between rounded-lg border bg-muted/40 p-3 font-mono text-sm">
        <span className="break-all">{value}</span>
        <Button type="button" variant="ghost" size="icon" aria-label={`Copy ${label.toLowerCase()}`}
          onClick={() => void navigator.clipboard.writeText(value).then(() => toast.success("Copied"), () => toast.error("Couldn't copy"))}>
          <Copy className="size-3.5" />
        </Button>
      </div>
    </div>
  );
  return (
    <>
      <DialogHeader>
        <DialogTitle>Login for {login.name}</DialogTitle>
        <DialogDescription>
          Give these to them. The password won&apos;t be shown again. After signing in they can see their own pay under My earnings.
        </DialogDescription>
      </DialogHeader>
      {row("Username", login.username)}
      {row("Password", login.password)}
      <DialogFooter><Button onClick={onDone}>Done</Button></DialogFooter>
    </>
  );
}

function EmployeeForm({
  employee,
  prefill,
  team,
  onDone,
}: {
  employee?: EmployeeDto;
  prefill?: { user_id: string; name: string };
  team: Array<{ user_id: string; name: string }>;
  onDone: (saved: boolean, created?: NewLogin) => void;
}) {
  const [name, setName] = useState(employee?.name ?? prefill?.name ?? "");
  const [phone, setPhone] = useState(employee?.phone ?? "");
  const [userId, setUserId] = useState<string>(employee?.user_id ?? prefill?.user_id ?? "");
  const [amount, setAmount] = useState(employee ? String(employee.salary_amount) : "");
  const [period, setPeriod] = useState<SalaryPeriod>(employee?.salary_period ?? "monthly");
  const [days, setDays] = useState(employee?.salary_period_days ? String(employee.salary_period_days) : "30");
  const [anchor, setAnchor] = useState(employee?.salary_anchor ?? "");
  // Salesmen are a store setting; without it these fields are neither shown nor sent.
  const { currentShop, hasPerm } = useShop();
  const salesmen = !!currentShop?.salesmen_enabled;
  const [isSalesman, setIsSalesman] = useState(!!employee?.is_salesman);
  const [commType, setCommType] = useState<CommissionType | "">(employee?.commission_type ?? "");
  const [commRate, setCommRate] = useState(employee?.commission_rate ? String(employee.commission_rate) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A login can be made right here, for someone who has none yet.
  const canAddLogin = hasPerm("staff", "create") && !employee?.user_id;
  const [roles, setRoles] = useState<{ id: string; name: string }[]>([]);
  const [roleId, setRoleId] = useState("");
  /** Set once the employee itself is saved, so a second try doesn't add them twice. */
  const [savedId, setSavedId] = useState<string | null>(employee?.id ?? null);
  useEffect(() => {
    if (userId !== NEW_LOGIN || roles.length) return;
    payrollApi.loginRoles()
      .then((r) => {
        setRoles(r);
        // The least that can do the job: a salesman's login is usually a till login.
        setRoleId(r.find((x) => /^cashier$/i.test(x.name))?.id ?? "");
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Couldn't load the roles"));
  }, [userId, roles.length]);

  // The current link stays pickable while editing, beside the unlinked logins.
  const logins = [
    ...(employee?.user_id ? [{ user_id: employee.user_id, name: employee.user_name ?? "Linked login" }] : []),
    ...team,
  ];

  const save = async () => {
    const amt = Number(amount);
    if (name.trim().length < 2) return setError("Enter a name.");
    if (!Number.isFinite(amt) || amt < 0) return setError("Enter the wage (0 or more).");
    const rate = Number(commRate);
    if (salesmen && isSalesman && commType) {
      if (!(rate > 0)) return setError(commType === "percent" ? "Enter the commission %." : "Enter the commission for each bill.");
      if (commType === "percent" && rate > 100) return setError("Commission can't be more than 100%.");
    }
    if (userId === NEW_LOGIN && !roleId) return setError("Pick a role for the new login.");
    setSaving(true);
    setError(null);
    const res = await payrollApi
      .saveEmployee({
        id: savedId,
        name: name.trim(),
        phone: phone.trim() || null,
        user_id: userId === NEW_LOGIN ? null : userId || null,
        salary_amount: amt,
        salary_period: period,
        salary_period_days: period === "custom" ? Math.max(1, Math.floor(Number(days) || 1)) : null,
        salary_anchor: period === "daily" ? null : anchor || null,
        ...(salesmen
          ? { is_salesman: isSalesman, commission_type: isSalesman && commType ? commType : null, commission_rate: isSalesman && commType ? rate : 0 }
          : {}),
      })
      .catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : "Failed to save" }));
    if (failure(res)) { setSaving(false); return setError(failure(res)!); }
    if (userId === NEW_LOGIN) {
      const id = (res as { id: string }).id;
      setSavedId(id);
      const made = await payrollApi
        .createLogin({ full_name: name.trim(), role_id: roleId, employee_id: id })
        .catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : "Failed to create the login" }));
      setSaving(false);
      if (failure(made)) return setError(`${name.trim()} is saved, but the login wasn't made: ${failure(made)}`);
      const c = made as { username: string; temp_password: string };
      toast.success("Employee saved and login created");
      return onDone(true, { name: name.trim(), username: c.username, password: c.temp_password });
    }
    setSaving(false);
    toast.success(employee ? "Employee updated" : "Employee added");
    onDone(true);
  };

  const help = anchorHelp(period);
  return (
    <>
      <DialogHeader>
        <DialogTitle>{employee ? `Edit ${employee.name}` : "Add employee"}</DialogTitle>
        <DialogDescription>
          Anyone you pay — they don&apos;t need a login. Payslips keep the wage they were made with.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="emp-name">Name</Label>
          <Input id="emp-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={80} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="emp-phone">Phone (optional)</Label>
          <PhoneInput id="emp-phone" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} />
        </div>
        <div className="space-y-1.5">
          <Label>Staff login (optional)</Label>
          <Select value={userId || NONE} onValueChange={(v) => setUserId(v === NONE ? "" : v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>No login</SelectItem>
              {canAddLogin && <SelectItem value={NEW_LOGIN}>Create a new login</SelectItem>}
              {logins.map((m) => (
                <SelectItem key={m.user_id} value={m.user_id}>{m.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {userId === NEW_LOGIN && (
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Role for the new login</Label>
            <Select value={roleId} onValueChange={setRoleId}>
              <SelectTrigger aria-label="Role for the new login"><SelectValue placeholder="Pick a role" /></SelectTrigger>
              <SelectContent>
                {roles.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Decides what they can open. A username and password are shown when you save.
            </p>
          </div>
        )}
        {userId && (
          <p className="text-xs text-muted-foreground sm:col-span-2">
            When they sign in, they see their own wage, commission and payslips under My earnings, and nobody else&apos;s.
          </p>
        )}
        <div className="space-y-1.5">
          <Label>Paid</Label>
          <Select value={period} onValueChange={(v) => setPeriod(v as SalaryPeriod)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {SALARY_PERIODS.map((p) => (
                <SelectItem key={p} value={p}>{SALARY_PERIOD_LABELS[p]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="emp-amount">{salaryAmountLabel(period, Number(days) || null)}</Label>
          <Input id="emp-amount" type="number" inputMode="decimal" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        {period === "custom" && (
          <div className="space-y-1.5">
            <Label htmlFor="emp-days">Days in a period</Label>
            <Input id="emp-days" type="number" min="1" max="3650" step="1" value={days} onChange={(e) => setDays(e.target.value)} />
          </div>
        )}
        {period !== "daily" && (
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Periods start on (optional)</Label>
            <DateInput value={anchor} onChange={(e) => setAnchor(e.target.value)} />
            {help && <p className="text-xs text-muted-foreground">{help}</p>}
          </div>
        )}
        {salesmen && (
          <div className="space-y-3 rounded-lg border p-3 sm:col-span-2">
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label htmlFor="emp-salesman">Salesman</Label>
                <p className="text-xs text-muted-foreground mt-0.5">Can be picked on a bill at the till.</p>
              </div>
              <Switch id="emp-salesman" checked={isSalesman} onCheckedChange={setIsSalesman} />
            </div>
            {isSalesman && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Commission</Label>
                  <Select value={commType || NONE} onValueChange={(v) => setCommType(v === NONE ? "" : (v as CommissionType))}>
                    <SelectTrigger aria-label="Commission"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>No commission, wage only</SelectItem>
                      <SelectItem value="percent">% of each bill</SelectItem>
                      <SelectItem value="fixed">Fixed amount per bill</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {commType && (
                  <div className="space-y-1.5">
                    <Label htmlFor="emp-rate">{commType === "percent" ? "Commission %" : "Amount per bill"}</Label>
                    <Input id="emp-rate" type="number" inputMode="decimal" min="0" max={commType === "percent" ? "100" : undefined} step="0.01"
                      value={commRate} onChange={(e) => setCommRate(e.target.value)} />
                  </div>
                )}
                {commType && (
                  <p className="text-xs text-muted-foreground sm:col-span-2">
                    Paid on top of the wage — leave the wage at 0 for commission only.
                    {commType === "percent" ? " Worked out on the bill after discount, without tax." : ""} A new rate
                    applies to new bills; bills already made keep theirs.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <DialogFooter>
        <Button variant="outline" onClick={() => onDone(false)} disabled={saving}>Cancel</Button>
        <Button onClick={() => void save()} disabled={saving}>{saving ? "Saving…" : employee ? "Save" : "Add employee"}</Button>
      </DialogFooter>
    </>
  );
}

// ─── Advance ─────────────────────────────────────────────────────────────────

export function AdvanceDialog({
  open,
  onOpenChange,
  employees,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employees: EmployeeDto[];
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open && (
          <AdvanceForm
            employees={employees}
            onDone={(saved) => {
              onOpenChange(false);
              if (saved) onSaved();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AdvanceForm({ employees, onDone }: { employees: EmployeeDto[]; onDone: (saved: boolean) => void }) {
  const [employeeId, setEmployeeId] = useState(employees[0]?.id ?? "");
  const [date, setDate] = useState(todayISO());
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [accountId, setAccountId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const amt = Number(amount);
    if (!employeeId) return setError("Pick an employee.");
    if (!(amt > 0)) return setError("Enter an amount above 0.");
    if (!date) return setError("Enter a date.");
    setSaving(true);
    setError(null);
    const res = await payrollApi
      .createAdvance({ employee_id: employeeId, date, amount: amt, note: note.trim() || null, account_id: accountId })
      .catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : "Failed to save" }));
    setSaving(false);
    if (failure(res)) return setError(failure(res)!);
    toast.success("Advance recorded — it comes off their next payslip");
    onDone(true);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Give advance</DialogTitle>
        <DialogDescription>Cash handed over ahead of payday. It is deducted on their next payslip.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label>Employee</Label>
          <Select value={employeeId} onValueChange={setEmployeeId}>
            <SelectTrigger><SelectValue placeholder="Pick an employee" /></SelectTrigger>
            <SelectContent>
              {employees.map((e) => (
                <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="adv-amount">Amount</Label>
          <Input id="adv-amount" type="number" inputMode="decimal" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        </div>
        <div className="space-y-1.5">
          <Label>Date</Label>
          <DateInput value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <AccountPicker value={accountId} onChange={setAccountId} label="Paid from" />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="adv-note">Note (optional)</Label>
          <Input id="adv-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
        </div>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <DialogFooter>
        <Button variant="outline" onClick={() => onDone(false)} disabled={saving}>Cancel</Button>
        <Button onClick={() => void save()} disabled={saving}>{saving ? "Saving…" : "Give advance"}</Button>
      </DialogFooter>
    </>
  );
}

// ─── Pay ─────────────────────────────────────────────────────────────────────

/** Confirm paying one or more finalized payslips: date and source account. */
export function PayDialog({
  open,
  onOpenChange,
  payslips,
  currency,
  onPaid,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  payslips: Array<{ id: string; name: string; net_pay: number }>;
  currency: string;
  onPaid: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open && (
          <PayForm
            payslips={payslips}
            currency={currency}
            onDone={(paid) => {
              onOpenChange(false);
              if (paid) onPaid();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PayForm({
  payslips,
  currency,
  onDone,
}: {
  payslips: Array<{ id: string; name: string; net_pay: number }>;
  currency: string;
  onDone: (paid: boolean) => void;
}) {
  const formatMoney = useFormatMoney();
  const [date, setDate] = useState(todayISO());
  const [accountId, setAccountId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const total = payslips.reduce((s, p) => s + p.net_pay, 0);

  const pay = async () => {
    if (!date) return setError("Enter the date paid.");
    setSaving(true);
    setError(null);
    const res = await payrollApi
      .pay({ ids: payslips.map((p) => p.id), date, account_id: accountId })
      .catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : "Failed to pay" }));
    setSaving(false);
    if (failure(res)) return setError(failure(res)!);
    toast.success(payslips.length === 1 ? "Payslip paid" : `${payslips.length} payslips paid`);
    onDone(true);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{payslips.length === 1 ? `Pay ${payslips[0].name}` : `Pay ${payslips.length} payslips`}</DialogTitle>
        <DialogDescription>Records the net pay as paid out. Only the owner can undo it.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-4">
        {payslips.length > 1 && (
          <div className="grid max-h-48 gap-1 overflow-y-auto rounded-md border p-2 text-sm">
            {payslips.map((p) => (
              <div key={p.id} className="flex justify-between gap-2">
                <span className="truncate">{p.name}</span>
                <span className="shrink-0 font-medium tabular-nums">{formatMoney(p.net_pay, currency)}</span>
              </div>
            ))}
          </div>
        )}
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-muted-foreground">Total to pay</span>
          <span className="text-2xl font-bold tabular-nums">{formatMoney(total, currency)}</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Paid on</Label>
            <DateInput value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <AccountPicker value={accountId} onChange={setAccountId} label="Paid from" />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={() => onDone(false)} disabled={saving}>Cancel</Button>
        <Button onClick={() => void pay()} disabled={saving || !date}>{saving ? "Paying…" : "Mark as paid"}</Button>
      </DialogFooter>
    </>
  );
}
