import React, { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  LayoutDashboard, ListChecks, Sparkles, Handshake, Wallet, FileText, Bell,
  BarChart3, Settings as SettingsIcon, Plus, Search, Check, Pencil, Trash2,
  CalendarDays, Clock, AlertTriangle, X, Send, Download, LogOut, ShieldCheck,
  ChevronRight, RotateCcw, Eye, EyeOff, Landmark, HeartPulse, Briefcase,
  GraduationCap, Users, User, FolderOpen, CircleDollarSign, BadgeCheck,
  Target, Brain, Mic, WifiOff, MoreHorizontal, Copy, Flag, Globe, ShieldAlert, MessagesSquare,
} from "lucide-react";

/* ---------------- types & helpers ---------------- */
type Kind = "responsibility" | "commitment" | "finance" | "document";
type View = "dashboard" | "responsibilities" | "assistant" | "goals" | "commitments" | "finance" | "documents" | "notifications" | "insights" | "settings";
interface Milestone { id: string; label: string; done: boolean }
interface Goal { id: string; title: string; why?: string; targetDate?: string; nextAction?: string; milestones: Milestone[]; demo?: boolean }
type ContextType = "Confirmed" | "Preference" | "Temporary" | "Inferred" | "Uncertain";
interface ContextEntry { id: string; label: string; detail: string; type: ContextType; group: string; demo?: boolean }
interface FeedbackEntry { id: string; category: string; message: string; createdAt?: string }
const FEEDBACK_CATEGORIES = ["General", "Bug", "AI extraction", "Feature request", "Accessibility", "Business enquiry", "Other"];
const CURRENCIES: Record<string, string> = { NGN: "₦", USD: "$", GBP: "£", EUR: "€", KES: "KSh ", GHS: "GH₵", ZAR: "R" };
const CYCLE = ["Capture", "Understand", "Organise", "Anticipate", "Act", "Follow through", "Learn"];

interface Item {
  id: string; kind: Kind; title: string; description?: string; category?: string;
  dueDate?: string; priority?: string; status?: string; person?: string; notes?: string;
  recurring?: string; reminder?: string; amount?: number; currency?: string; subtype?: string;
  madeDate?: string; warningDays?: number; snoozeCount?: number; completedAt?: string; demo?: boolean;
  reminderType?: string;
}
interface Settings {
  name: string; email: string; signedIn: boolean; demoCleared: boolean; readKeys: string[];
  consent: "unknown" | "accepted" | "declined"; ageConfirmed: boolean;
  prefs: { urgent: boolean; important: boolean; upcoming: boolean; weeklyDigest: boolean };
  privacy: { analytics: boolean; familySharing: boolean };
  onboarded?: boolean; lowBandwidth?: boolean; currencyCode?: string; timezone?: string; dateFormat?: string;
  memoryOn?: boolean; customCategories?: string[]; focusArea?: string;
  quietHours?: { enabled: boolean; start: string; end: string }; reminderFrequency?: string;
}
const CATEGORIES = ["Personal", "Financial", "Work", "Family", "Health", "Education", "Documents", "Other"];
const CAT_ICON: Record<string, any> = { Personal: User, Financial: CircleDollarSign, Work: Briefcase, Family: Users, Health: HeartPulse, Education: GraduationCap, Documents: FolderOpen, Other: ListChecks };

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (n: number, base = new Date()) => { const d = new Date(base); d.setDate(d.getDate() + n); return iso(d); };
const todayISO = () => iso(new Date());
function diffDays(date?: string): number | null {
  if (!date) return null;
  const a = new Date(todayISO() + "T00:00:00"); const b = new Date(date + "T00:00:00");
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}
const DATE_PREFS = { timezone: "", dateFormat: "dmy" };
function fmtDate(date?: string) {
  if (!date) return "No date";
  const d = new Date(date + "T12:00:00");
  try {
    if (DATE_PREFS.dateFormat === "iso") return date;
    const opts: Intl.DateTimeFormatOptions = DATE_PREFS.dateFormat === "mdy"
      ? { weekday: "short", month: "short", day: "numeric", year: "numeric" }
      : { weekday: "short", day: "numeric", month: "short", year: "numeric" };
    if (DATE_PREFS.timezone) opts.timeZone = DATE_PREFS.timezone;
    return d.toLocaleDateString(undefined, opts);
  } catch { return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" }); }
}
function dueLabel(it: Item) {
  const d = diffDays(it.dueDate);
  if (d === null) return "No date set";
  if (it.status === "completed") return fmtDate(it.dueDate);
  if (d < 0) return `Overdue by ${Math.abs(d)}d · ${fmtDate(it.dueDate)}`;
  if (d === 0) return "Due today";
  if (d === 1) return "Due tomorrow";
  return `In ${d} days · ${fmtDate(it.dueDate)}`;
}
const isOverdue = (it: Item) => it.status !== "completed" && (diffDays(it.dueDate) ?? 99) < 0;
const money = (it: Item) => `${it.currency || "$"}${Number(it.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Vercel standalone data layer: browser localStorage (per-device, no accounts).
// Replace with production API + auth + RLS before public launch. See README.
async function api(action: string, args: any) {
  const KEY = "phrona_records_v1";
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };
  const save = (r: any[]) => localStorage.setItem(KEY, JSON.stringify(r));
  let recs = load();
  if (action === "records.list") return { records: recs };
  if (action === "records.create") { const rec = { id: crypto.randomUUID(), value: args.value }; recs.push(rec); save(recs); return rec; }
  if (action === "records.replace") { recs = recs.map((r: any) => r.id === args.id ? { ...r, value: args.value } : r); save(recs); return { id: args.id, value: args.value }; }
  if (action === "records.delete") { save(recs.filter((r: any) => r.id !== args.id)); return { deleted: true }; }
  throw new Error("Unknown action");
}
const COLLECTION = "phrona_items";

/* ---------------- motion helpers ---------------- */
const LeavingContext = React.createContext<Set<string>>(new Set());
function useCountUp(target: number, duration = 900): number {
  const [val, setVal] = useState(0);
  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setVal(target); return; }
    let raf = 0; const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      setVal(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return val;
}
function AnimatedNumber({ value, decimals = 0, prefix = "" }: { value: number; decimals?: number; prefix?: string }) {
  const v = useCountUp(value);
  return <>{prefix}{v.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}</>;
}

/* ---------------- validation, sanitisation, masked errors ----------------
   All user text is rendered as React text nodes (never innerHTML), and is
   additionally stripped of markup here as defence in depth. */
const DISPOSABLE_DOMAINS = ["mailinator.com", "tempmail.com", "temp-mail.org", "guerrillamail.com", "10minutemail.com", "yopmail.com", "throwaway.email", "sharklasers.com", "getnada.com", "maildrop.cc", "dispostable.com", "fakeinbox.com", "trashmail.com", "mintemail.com", "mohmal.com", "emailondeck.com"];
const LIMITS = { title: 120, description: 500, person: 80, notes: 500, name: 80, email: 254 };
function cleanText(v: unknown, max: number): string {
  return String(v ?? "")
    .replace(/<[^>]*>/g, " ")                       // strip HTML/script tags
    .replace(/javascript\s*:/gi, "").replace(/data\s*:\s*text\/html/gi, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ").trim().slice(0, max);
}
function validateEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  if (!email) return "Please enter an email address.";
  if (email.length > LIMITS.email) return "That email address is too long.";
  if (!/^[^\s@<>()[\]\\.,;:"']+@[^\s@<>()[\]\\.,;:"']+\.[a-z]{2,}$/i.test(email)) return "That email doesn't look valid.";
  const domain = email.split("@")[1];
  if (DISPOSABLE_DOMAINS.includes(domain)) return "Disposable email addresses aren't accepted — please use a permanent email. One account per email address.";
  return null;
}
function validDate(v?: string): boolean {
  if (!v) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + "T00:00:00");
  return !isNaN(d.getTime()) && iso(d) === v && d.getFullYear() >= 1900 && d.getFullYear() <= 2200;
}
function sanitizeItem(d: Item): { item: Item; error: string | null } {
  const item: Item = { ...d,
    title: cleanText(d.title, LIMITS.title), description: cleanText(d.description, LIMITS.description),
    person: cleanText(d.person, LIMITS.person), notes: cleanText(d.notes, LIMITS.notes),
    category: cleanText(d.category, 40) || "Personal",
    priority: ["High", "Medium", "Low"].includes(d.priority || "") ? d.priority : "Medium",
    status: d.status === "completed" ? "completed" : "pending",
    recurring: ["None", "Daily", "Weekly", "Monthly", "Yearly"].includes(d.recurring || "") ? d.recurring : "None",
    reminder: ["None", "Same day", "1 day before", "2 days before", "3 days before", "1 week before"].includes(d.reminder || "") ? d.reminder : "1 day before",
    currency: ["$", "€", "£", "₹", "R", "₦", "KSh ", "GH₵"].includes(d.currency || "") ? d.currency : "$",
    reminderType: ["Standard", "Preparation", "Follow-up", "Escalating"].includes(d.reminderType || "") ? d.reminderType : "Standard",
  };
  if (!item.title) return { item, error: "Please give it a title (plain text only)." };
  if (/^\./.test(item.title)) return { item, error: "Titles can't start with a dot — dotfile-style names like “.env” are blocked." };
  if (!validDate(item.dueDate) || !validDate(item.madeDate)) return { item, error: "That date isn't valid. Please pick a real calendar date." };
  if (item.kind === "finance") {
    const amt = Number(item.amount);
    if (item.amount === undefined || isNaN(amt) || amt < 0 || amt > 10000000) return { item, error: "Please enter a valid amount between 0 and 10,000,000." };
    item.amount = Math.round(amt * 100) / 100;
    if (!["Bill", "Subscription", "Recurring payment", "Trial expiry", "Expected expense"].includes(item.subtype || "")) item.subtype = "Bill";
  }
  if (item.kind === "document") {
    if (!item.dueDate) return { item, error: "Please set the expiry date." };
    if (!["Passport", "ID document", "Insurance", "Licence", "Contract", "Warranty", "Other"].includes(item.subtype || "")) item.subtype = "Other";
    item.warningDays = Math.min(365, Math.max(1, Math.round(Number(item.warningDays) || 30)));
  }
  return { item, error: null };
}
/* Masked errors: users see a generic message + reference ID; full detail
   goes only to the log function (console in this prototype; a real log
   service with the same ID once a backend exists). */
function maskedError(context: string, err: unknown): string {
  const id = "PHR-" + Math.random().toString(36).slice(2, 8).toUpperCase();
  console.warn(`[${id}] ${context}:`, err instanceof Error ? err.message : String(err));
  return `Something went wrong and nothing was lost. Please try again. (Ref ${id})`;
}

/* ---------------- demo data (labelled, clearable) ---------------- */
function demoItems(): Item[] {
  const mk = (p: Partial<Item> & { title: string; kind: Kind }): Item => ({ id: "demo-" + p.title.toLowerCase().replace(/[^a-z0-9]+/g, "-"), status: "pending", priority: "Medium", demo: true, snoozeCount: 0, ...p });
  return [
    mk({ kind: "responsibility", title: "Submit quarterly report to manager", category: "Work", dueDate: addDays(-2), priority: "High", person: "Manager", description: "Final numbers plus the summary page.", recurring: "None", reminder: "1 day before", snoozeCount: 2 }),
    mk({ kind: "responsibility", title: "Book dentist check-up", category: "Health", dueDate: addDays(0), priority: "Medium", person: "BrightSmile Clinic", reminder: "Same day" }),
    mk({ kind: "responsibility", title: "Renew car insurance policy", category: "Documents", dueDate: addDays(3), priority: "High", person: "Insurer", description: "Compare renewal quote before paying.", reminder: "3 days before" }),
    mk({ kind: "responsibility", title: "Buy birthday gift for Mum", category: "Family", dueDate: addDays(5), priority: "Medium", person: "Mum", reminder: "2 days before" }),
    mk({ kind: "responsibility", title: "Finish online course module 4", category: "Education", dueDate: addDays(6), priority: "Low", recurring: "Weekly", reminder: "1 day before", snoozeCount: 1 }),
    mk({ kind: "responsibility", title: "Water the plants", category: "Personal", dueDate: addDays(1), priority: "Low", recurring: "Weekly", reminder: "Same day" }),
    mk({ kind: "responsibility", title: "File tax documents", category: "Financial", dueDate: addDays(12), priority: "High", reminder: "1 week before" }),
    mk({ kind: "responsibility", title: "Pay electricity bill", category: "Financial", dueDate: addDays(-1), status: "completed", completedAt: addDays(-1), priority: "High" }),
    mk({ kind: "responsibility", title: "Morning run — 5k", category: "Health", dueDate: addDays(-1), status: "completed", completedAt: addDays(-1), priority: "Low" }),
    mk({ kind: "responsibility", title: "Reply to landlord about lease", category: "Personal", dueDate: addDays(-3), status: "completed", completedAt: addDays(-2), priority: "Medium" }),
    mk({ kind: "commitment", title: "Send project files", person: "Alex (colleague)", madeDate: addDays(-3), dueDate: addDays(0), priority: "High", description: "Promised the final design files." }),
    mk({ kind: "commitment", title: "Help Sam move house", person: "Sam", madeDate: addDays(-7), dueDate: addDays(4), priority: "Medium" }),
    mk({ kind: "commitment", title: "Review Priya's CV", person: "Priya", madeDate: addDays(-5), dueDate: addDays(-1), priority: "Medium", snoozeCount: 1 }),
    mk({ kind: "commitment", title: "Call Grandma on Sunday", person: "Grandma", madeDate: addDays(-2), dueDate: addDays(2), status: "completed", completedAt: addDays(0), priority: "Low" }),
    mk({ kind: "finance", title: "Electricity bill", subtype: "Bill", amount: 86.4, currency: "$", dueDate: addDays(2), priority: "High", recurring: "Monthly", reminder: "3 days before" }),
    mk({ kind: "finance", title: "Music streaming subscription", subtype: "Subscription", amount: 11.99, currency: "$", dueDate: addDays(6), priority: "Low", recurring: "Monthly" }),
    mk({ kind: "finance", title: "Rent", subtype: "Recurring payment", amount: 1450, currency: "$", dueDate: addDays(9), priority: "High", recurring: "Monthly", reminder: "1 week before" }),
    mk({ kind: "finance", title: "Design tool free trial ends", subtype: "Trial expiry", amount: 24, currency: "$", dueDate: addDays(1), priority: "Medium", description: "Cancel before it converts to paid." }),
    mk({ kind: "finance", title: "Gym membership", subtype: "Subscription", amount: 39, currency: "$", dueDate: addDays(-4), status: "completed", completedAt: addDays(-4), recurring: "Monthly" }),
    mk({ kind: "document", title: "Passport", subtype: "Passport", dueDate: addDays(48), warningDays: 90, priority: "High", description: "Renewal takes several weeks — start early." }),
    mk({ kind: "document", title: "Driving licence", subtype: "Licence", dueDate: addDays(210), warningDays: 60, priority: "Medium" }),
    mk({ kind: "document", title: "Home insurance policy", subtype: "Insurance", dueDate: addDays(18), warningDays: 30, priority: "High" }),
    mk({ kind: "document", title: "Laptop warranty", subtype: "Warranty", dueDate: addDays(-10), warningDays: 30, priority: "Low" }),
  ];
}
/* Respect data-saver / slow connections / reduced motion by default.
   A saved user preference always overrides this. */
const LOW_BW_DEFAULT = (() => {
  try {
    const c: any = (navigator as any).connection;
    return !!(c?.saveData || ["slow-2g", "2g"].includes(c?.effectiveType) || window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch { return false; }
})();
const DEFAULT_SETTINGS: Settings = {
  name: "", email: "", signedIn: false, demoCleared: false, readKeys: [],
  consent: "unknown", ageConfirmed: false,
  prefs: { urgent: true, important: true, upcoming: true, weeklyDigest: false },
  privacy: { analytics: false, familySharing: false },
  onboarded: false, lowBandwidth: LOW_BW_DEFAULT, currencyCode: "NGN", timezone: "", dateFormat: "dmy",
  memoryOn: true, customCategories: [], quietHours: { enabled: false, start: "22:00", end: "07:00" }, reminderFrequency: "Balanced",
};
function demoGoals(): Goal[] {
  return [
    { id: "demo-goal-passport", title: "Renew passport without last-minute stress", why: "Travel stays possible and calm.", targetDate: addDays(40), nextAction: "Check photo requirements", demo: true,
      milestones: [{ id: "m1", label: "Check expiry and requirements", done: true }, { id: "m2", label: "Gather documents and photos", done: false }, { id: "m3", label: "Submit application", done: false }, { id: "m4", label: "Collect new passport", done: false }] },
    { id: "demo-goal-buffer", title: "Build a one-month bills buffer", why: "Rent and bills stop competing in the same week.", targetDate: addDays(90), nextAction: "List fixed monthly obligations", demo: true,
      milestones: [{ id: "m5", label: "List fixed obligations", done: true }, { id: "m6", label: "Set a weekly amount aside", done: false }, { id: "m7", label: "Reach half a month", done: false }] },
  ];
}
function demoContexts(): ContextEntry[] {
  return [
    { id: "demo-ctx-1", label: "Manager", detail: "Receives the quarterly report", type: "Confirmed", group: "Person", demo: true },
    { id: "demo-ctx-2", label: "Reminder style", detail: "Prefers a nudge the day before, not on the day", type: "Preference", group: "Preference", demo: true },
    { id: "demo-ctx-3", label: "Weekly course", detail: "Course module seems to recur weekly — not confirmed as a routine", type: "Inferred", group: "Routine", demo: true },
  ];
}

/* ---------------- small UI ---------------- */
function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <rect x="2" y="2" width="44" height="44" rx="12" fill="#172A43" />
      <path d="M17 36 V13 h8.5 a8 8 0 0 1 0 16 H17" fill="none" stroke="#F7F9FC" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <circle className="logo-node" cx="33" cy="13" r="3.4" fill="#70DCC1" /><circle className="logo-node" style={{ animationDelay: ".35s" }} cx="36" cy="33" r="2.6" fill="#18A779" />
      <path d="M30 15.5 L34.5 30.5" stroke="#70DCC1" strokeWidth="1.6" strokeDasharray="2.5 2.5" />
    </svg>
  );
}
const btn = "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition hover:opacity-90 disabled:opacity-50";
const btnPrimary = btn + " bg-[var(--emerald)] text-white";
const btnGhost = btn + " bg-white border border-[var(--line)] text-[var(--ink)]";
const inputCls = "w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2.5 text-sm min-w-0";
const labelCls = "block text-xs font-bold uppercase tracking-wide text-[var(--grey)] mb-1";

function Badge({ children, tone = "grey" }: { children: React.ReactNode; tone?: string }) {
  const tones: Record<string, string> = {
    grey: "bg-slate-100 text-slate-600", red: "bg-red-50 text-red-700", amber: "bg-amber-50 text-amber-700",
    green: "bg-emerald-50 text-emerald-700", teal: "bg-teal-50 text-teal-700", navy: "bg-[#172A43] text-white",
  };
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${tones[tone]}`}>{children}</span>;
}
function PriorityBadge({ p }: { p?: string }) {
  if (p === "High") return <Badge tone="red">High priority</Badge>;
  if (p === "Low") return <Badge>Low</Badge>;
  return <Badge tone="amber">Medium</Badge>;
}
function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className="flex h-11 w-12 shrink-0 items-center justify-center rounded-full">
      <span className={`relative block h-7 w-12 rounded-full transition ${on ? "bg-[var(--emerald)]" : "bg-slate-400"}`}>
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-6" : "left-1"}`} />
      </span>
    </button>
  );
}
function Empty({ text, action }: { text: string; action?: React.ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-[var(--line)] bg-white/60 px-5 py-10 text-center">
    <p className="text-sm text-[var(--grey)]">{text}</p>{action && <div className="mt-4">{action}</div>}</div>;
}
function Collapsible({ title, children, defaultOpen = true }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="overflow-hidden rounded-3xl border border-[var(--line)] bg-white shadow-sm">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 px-6 py-5 text-left">
        <h2 className="text-base font-extrabold tracking-tight">{title}</h2>
        <ChevronRight size={18} className={`shrink-0 text-[var(--grey)] transition-transform duration-300 ${open ? "rotate-90" : ""}`} />
      </button>
      <div className={`acc-body ${open ? "open" : ""}`}><div className="acc-inner"><div className="px-6 pb-6">{children}</div></div></div>
    </section>
  );
}

/* ---------------- app ---------------- */
export default function App() {
  const [view, setView] = useState<View>("dashboard");
  const [realItems, setRealItems] = useState<Item[]>([]);
  const [demo, setDemo] = useState<Item[]>(() => demoItems());
  const [realGoals, setRealGoals] = useState<Goal[]>([]);
  const [demoGoalList, setDemoGoalList] = useState<Goal[]>(() => demoGoals());
  const [realContexts, setRealContexts] = useState<ContextEntry[]>([]);
  const [feedbacks, setFeedbacks] = useState<FeedbackEntry[]>([]);
  const [demoContextList, setDemoContextList] = useState<ContextEntry[]>(() => demoContexts());
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [moreOpen, setMoreOpen] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [settingsId, setSettingsId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [storageNote, setStorageNote] = useState("");
  const [toast, setToast] = useState("");
  const [toastOut, setToastOut] = useState(false);
  const [form, setForm] = useState<{ draft: Item; isNew: boolean } | null>(null);
  const [leaving, setLeaving] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<{ title: string; body: string; actionLabel: string; run: () => void } | null>(null);
  const [authMode, setAuthMode] = useState<null | "login" | "signup" | "recover">(null);
  const [legal, setLegal] = useState<null | "privacy" | "terms">(null);
  const toastTimers = useRef<any[]>([]);

  const showToast = (m: string) => { toastTimers.current.forEach(clearTimeout); setToast(m); setToastOut(false); toastTimers.current = [setTimeout(() => setToastOut(true), 3800), setTimeout(() => setToast(""), 4150)]; };
  useEffect(() => { DATE_PREFS.timezone = settings.timezone || ""; DATE_PREFS.dateFormat = settings.dateFormat || "dmy"; }, [settings.timezone, settings.dateFormat]);
  useEffect(() => {
    const on = () => setOnline(true); const off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const data = await api("records.list", { collection: COLLECTION });
        const recs = data.records || [];
        const items: Item[] = []; const gs: Goal[] = []; const cs: ContextEntry[] = []; const fs: FeedbackEntry[] = [];
        for (const r of recs) {
          if (r.value?.kind === "settings") { setSettings({ ...DEFAULT_SETTINGS, ...r.value.settings, lowBandwidth: r.value.settings?.lowBandwidth ?? LOW_BW_DEFAULT, prefs: { ...DEFAULT_SETTINGS.prefs, ...(r.value.settings?.prefs || {}) }, privacy: { ...DEFAULT_SETTINGS.privacy, ...(r.value.settings?.privacy || {}) }, quietHours: { ...DEFAULT_SETTINGS.quietHours!, ...(r.value.settings?.quietHours || {}) } }); setSettingsId(r.id); }
          else if (r.value?.kind === "goal") gs.push({ ...r.value.goal, id: r.id, demo: false });
          else if (r.value?.kind === "context") cs.push({ ...r.value.context, id: r.id, demo: false });
          else if (r.value?.kind === "feedback") fs.push({ ...r.value.feedback, id: r.id });
          else if (r.value?.title) items.push({ ...r.value, id: r.id, demo: false });
        }
        setRealItems(items); setRealGoals(gs); setRealContexts(cs); setFeedbacks(fs);
      } catch {
        setStorageNote("Saved storage is unavailable in this preview — changes are kept for this session only.");
      } finally { setLoading(false); }
    })();
  }, []);

  const items = useMemo(() => [...realItems, ...(settings.demoCleared ? [] : demo)], [realItems, demo, settings.demoCleared]);
  const goals = useMemo(() => [...realGoals, ...(settings.demoCleared ? [] : demoGoalList)], [realGoals, demoGoalList, settings.demoCleared]);
  const contexts = useMemo(() => [...realContexts, ...(settings.demoCleared ? [] : demoContextList)], [realContexts, demoContextList, settings.demoCleared]);
  const allCategories = useMemo(() => [...CATEGORIES, ...((settings.customCategories || []).filter(c => !CATEGORIES.includes(c)))], [settings.customCategories]);
  const byKind = (k: Kind) => items.filter(i => i.kind === k);
  const open = items.filter(i => i.status !== "completed" && i.kind !== "document");
  const overdue = open.filter(isOverdue);
  const dueToday = open.filter(i => diffDays(i.dueDate) === 0);
  const upcoming = open.filter(i => { const d = diffDays(i.dueDate); return d !== null && d > 0 && d <= 7; }).sort((a, b) => (a.dueDate || "").localeCompare(b.dueDate || ""));
  const completed = items.filter(i => i.status === "completed").sort((a, b) => (b.completedAt || "").localeCompare(a.completedAt || ""));
  const hasDemo = !settings.demoCleared && demo.length > 0;

  /* ---- persistence ---- */
  async function persistSettings(next: Settings, announce = false) {
    setSettings(next);
    try {
      const value = { kind: "settings", settings: next };
      if (settingsId) await api("records.replace", { collection: COLLECTION, id: settingsId, value });
      else { const rec = await api("records.create", { collection: COLLECTION, value }); setSettingsId(rec.id); }
      if (announce) showToast("Settings saved.");
    } catch (e) { if (announce) showToast(maskedError("persistSettings", e)); }
  }
  async function createItem(draft: Item): Promise<Item> {
    const { id, demo: _d, ...value } = draft;
    try {
      const rec = await api("records.create", { collection: COLLECTION, value });
      const saved = { ...value, id: rec.id } as Item;
      setRealItems(prev => [...prev, saved]);
      showToast(`Added “${draft.title}”.`);
      return saved;
    } catch (e) {
      const local = { ...draft, id: "local-" + Date.now(), demo: false };
      setRealItems(prev => [...prev, local]);
      showToast(`Added “${draft.title}” for this session. ${maskedError("createItem", e)}`);
      return local;
    }
  }
  async function updateItem(it: Item, patch: Partial<Item>, msg?: string) {
    const next = { ...it, ...patch };
    if (it.demo) { setDemo(prev => prev.map(x => x.id === it.id ? next : x)); if (msg) showToast(msg); return; }
    setRealItems(prev => prev.map(x => x.id === it.id ? next : x));
    if (it.id.startsWith("local-")) { if (msg) showToast(msg); return; }
    try {
      const { id, demo: _d, ...value } = next;
      await api("records.replace", { collection: COLLECTION, id: it.id, value });
      if (msg) showToast(msg);
    } catch (e) { showToast(`Change kept for this session. ${maskedError("updateItem", e)}`); }
  }
  async function deleteItem(it: Item) {
    if (it.demo) { setDemo(prev => prev.filter(x => x.id !== it.id)); showToast(`Deleted demo item “${it.title}”.`); return; }
    setRealItems(prev => prev.filter(x => x.id !== it.id));
    if (it.id.startsWith("local-")) { showToast(`Deleted “${it.title}”.`); return; }
    try { await api("records.delete", { collection: COLLECTION, id: it.id }); showToast(`Deleted “${it.title}”.`); }
    catch (e) { showToast(`Removed for this session. ${maskedError("deleteItem", e)}`); }
  }
  /* ---- goals & personal context persistence (same records API) ---- */
  async function saveGoal(g: Goal): Promise<Goal> {
    const clean: Goal = { ...g, title: cleanText(g.title, 120), why: cleanText(g.why, 300), nextAction: cleanText(g.nextAction, 160),
      milestones: (g.milestones || []).slice(0, 30).map(m => ({ id: m.id || "m" + Math.random().toString(36).slice(2, 8), label: cleanText(m.label, 120), done: !!m.done })).filter(m => m.label) };
    if (g.demo) { setDemoGoalList(prev => prev.some(x => x.id === g.id) ? prev.map(x => x.id === g.id ? clean : x) : [clean, ...prev]); showToast(`Saved goal “${clean.title}”.`); return clean; }
    try {
      const { id, demo: _d, ...rest } = clean;
      if (id && !id.startsWith("local-")) { await api("records.replace", { collection: COLLECTION, id, value: { kind: "goal", goal: rest } }); setRealGoals(prev => prev.map(x => x.id === id ? clean : x)); }
      else { const rec = await api("records.create", { collection: COLLECTION, value: { kind: "goal", goal: rest } }); clean.id = rec.id; setRealGoals(prev => [clean, ...prev]); }
      showToast(`Saved goal “${clean.title}”.`); return clean;
    } catch (e) { const local = { ...clean, id: clean.id || "local-" + Date.now() }; setRealGoals(prev => prev.some(x => x.id === local.id) ? prev.map(x => x.id === local.id ? local : x) : [local, ...prev]); showToast(`Goal kept for this session. ${maskedError("saveGoal", e)}`); return local; }
  }
  async function deleteGoal(g: Goal) {
    if (g.demo) { setDemoGoalList(prev => prev.filter(x => x.id !== g.id)); showToast(`Deleted demo goal “${g.title}”.`); return; }
    setRealGoals(prev => prev.filter(x => x.id !== g.id));
    if (g.id.startsWith("local-")) { showToast(`Deleted goal “${g.title}”.`); return; }
    try { await api("records.delete", { collection: COLLECTION, id: g.id }); showToast(`Deleted goal “${g.title}”.`); } catch (e) { showToast(`Removed for this session. ${maskedError("deleteGoal", e)}`); }
  }
  async function saveContext(c: ContextEntry): Promise<ContextEntry> {
    const clean: ContextEntry = { ...c, label: cleanText(c.label, 80), detail: cleanText(c.detail, 300), group: cleanText(c.group, 40) || "Other",
      type: (["Confirmed", "Preference", "Temporary", "Inferred", "Uncertain"].includes(c.type) ? c.type : "Uncertain") as ContextType };
    if (c.demo) { setDemoContextList(prev => prev.some(x => x.id === c.id) ? prev.map(x => x.id === c.id ? clean : x) : [clean, ...prev]); showToast("Memory updated."); return clean; }
    try {
      const { id, demo: _d, ...rest } = clean;
      if (id && !id.startsWith("local-")) { await api("records.replace", { collection: COLLECTION, id, value: { kind: "context", context: rest } }); setRealContexts(prev => prev.map(x => x.id === id ? clean : x)); }
      else { const rec = await api("records.create", { collection: COLLECTION, value: { kind: "context", context: rest } }); clean.id = rec.id; setRealContexts(prev => [clean, ...prev]); }
      showToast("Memory saved — you can edit or delete it any time."); return clean;
    } catch (e) { const local = { ...clean, id: clean.id || "local-" + Date.now() }; setRealContexts(prev => prev.some(x => x.id === local.id) ? prev.map(x => x.id === local.id ? local : x) : [local, ...prev]); showToast(`Memory kept for this session. ${maskedError("saveContext", e)}`); return local; }
  }
  async function deleteContext(c: ContextEntry) {
    if (c.demo) { setDemoContextList(prev => prev.filter(x => x.id !== c.id)); showToast("Forgotten."); return; }
    setRealContexts(prev => prev.filter(x => x.id !== c.id));
    if (c.id.startsWith("local-")) { showToast("Forgotten."); return; }
    try { await api("records.delete", { collection: COLLECTION, id: c.id }); showToast("Forgotten."); } catch (e) { showToast(`Removed for this session. ${maskedError("deleteContext", e)}`); }
  }
  async function resetPersonalisation() {
    const real = realContexts.filter(c => !c.id.startsWith("local-"));
    let deleted = 0; let error: string | null = null;
    try { for (const c of real) { await api("records.delete", { collection: COLLECTION, id: c.id }); deleted++; } }
    catch (e: any) { error = e?.message || String(e); }
    setRealContexts([]); setDemoContextList([]);
    persistSettings({ ...settings, memoryOn: true, privacy: { ...settings.privacy, analytics: false } });
    showToast(error ? `Forgot ${deleted}; ${real.length - deleted} could not be deleted. ${maskedError("resetPersonalisation", error)}` : "Personalisation reset — PHRONA has forgotten its remembered context.");
  }
  async function submitFeedback(category: string, message: string): Promise<boolean> {
    const clean = { category: FEEDBACK_CATEGORIES.includes(category) ? category : "General", message: cleanText(message, 1000), createdAt: todayISO() };
    if (!clean.message) { showToast("Please write a little feedback first."); return false; }
    try {
      const rec = await api("records.create", { collection: COLLECTION, value: { kind: "feedback", feedback: clean } });
      setFeedbacks(prev => [{ ...clean, id: rec.id }, ...prev]);
      showToast("Feedback saved — thank you. It is stored as a record in this app, not emailed.");
      return true;
    } catch (e) {
      setFeedbacks(prev => [{ ...clean, id: "local-" + Date.now() }, ...prev]);
      showToast(`Feedback kept for this session only. ${maskedError("submitFeedback", e)}`);
      return true;
    }
  }
  async function deleteFeedback(f: FeedbackEntry) {
    setFeedbacks(prev => prev.filter(x => x.id !== f.id));
    if (f.id.startsWith("local-")) { showToast("Feedback deleted."); return; }
    try { await api("records.delete", { collection: COLLECTION, id: f.id }); showToast("Feedback deleted."); }
    catch (e) { showToast(`Removed for this session. ${maskedError("deleteFeedback", e)}`); }
  }
  const beginDelete = (it: Item) => {
    if (leaving.has(it.id)) return;
    setLeaving(prev => new Set(prev).add(it.id));
    setTimeout(() => {
      deleteItem(it);
      setLeaving(prev => { const n = new Set(prev); n.delete(it.id); return n; });
    }, 300);
  };
  const toggleDone = (it: Item) => {
    const done = it.status === "completed";
    updateItem(it, { status: done ? "pending" : "completed", completedAt: done ? undefined : todayISO() },
      done ? `Reopened “${it.title}”.` : it.kind === "finance" ? `Marked “${it.title}” as paid.` : `Completed “${it.title}”. Well done.`);
  };
  const snooze = (it: Item) => updateItem(it, { dueDate: addDays(1, new Date((it.dueDate || todayISO()) + "T00:00:00")), snoozeCount: (it.snoozeCount || 0) + 1 }, `Postponed “${it.title}” by a day.`);

  const blank = (kind: Kind): Item => ({ id: "", kind, title: "", status: "pending", priority: "Medium", category: "Personal", dueDate: addDays(1), currency: CURRENCIES[settings.currencyCode || "NGN"] || "₦", recurring: "None", reminder: "1 day before", reminderType: "Standard", warningDays: 30, subtype: kind === "finance" ? "Bill" : kind === "document" ? "Passport" : "", madeDate: todayISO(), snoozeCount: 0 });
  const openNew = (kind: Kind = "responsibility") => setForm({ draft: blank(kind), isNew: true });
  const openEdit = (it: Item) => setForm({ draft: { ...it }, isNew: false });

  /* ---- notifications ---- */
  interface Notif { key: string; level: string; title: string; body: string; item?: Item }
  const notifs: Notif[] = useMemo(() => {
    const list: Notif[] = [];
    for (const it of items) {
      const d = diffDays(it.dueDate);
      if (it.kind === "document") {
        if (d !== null && d < 0) list.push({ key: it.id + "-exp", level: "Urgent", title: `${it.title} has expired`, body: `Expired ${fmtDate(it.dueDate)}. Arrange renewal.`, item: it });
        else if (d !== null && d <= (it.warningDays || 30)) list.push({ key: it.id + "-exp", level: d <= 14 ? "Important" : "Upcoming", title: `${it.title} expires in ${d} days`, body: `Expiry ${fmtDate(it.dueDate)}. Start renewal in good time.`, item: it });
        continue;
      }
      if (it.status === "completed") {
        if ((diffDays(it.completedAt) ?? -99) >= -3) list.push({ key: it.id + "-done", level: "Completed", title: `Done: ${it.title}`, body: `Completed ${fmtDate(it.completedAt)}.`, item: it });
        continue;
      }
      if (d === null) continue;
      if (d < 0) list.push({ key: it.id + "-od", level: "Urgent", title: `Overdue: ${it.title}`, body: dueLabel(it) + (it.person ? ` · ${it.person}` : ""), item: it });
      else if (d === 0) list.push({ key: it.id + "-today", level: "Important", title: `Due today: ${it.title}`, body: it.kind === "finance" ? `${money(it)} due today.` : "Needs your attention today.", item: it });
      else if (d <= 3) list.push({ key: it.id + "-soon", level: "Upcoming", title: `Coming up: ${it.title}`, body: dueLabel(it), item: it });
    }
    if (hasDemo) list.push({ key: "demo-note", level: "Informational", title: "Demonstration data is showing", body: "Items marked Demo are examples. Clear them any time in Settings." });
    const order: Record<string, number> = { Urgent: 0, Important: 1, Upcoming: 2, Informational: 3, Completed: 4 };
    return list.sort((a, b) => order[a.level] - order[b.level]);
  }, [items, hasDemo]);
  const unread = notifs.filter(n => !settings.readKeys.includes(n.key)).length;

  const NAV: { id: View; label: string; icon: any; badge?: number }[] = [
    { id: "dashboard", label: "Today", icon: LayoutDashboard },
    { id: "assistant", label: "PHRONA AI", icon: Sparkles },
    { id: "responsibilities", label: "My Life", icon: ListChecks, badge: overdue.filter(i => i.kind === "responsibility").length || undefined },
    { id: "goals", label: "Plans & Goals", icon: Target },
    { id: "commitments", label: "Commitments", icon: Handshake },
    { id: "finance", label: "Finance", icon: Wallet },
    { id: "documents", label: "Documents", icon: FileText },
    { id: "notifications", label: "Notifications", icon: Bell, badge: unread || undefined },
    { id: "insights", label: "Insights", icon: BarChart3 },
    { id: "settings", label: "Settings", icon: SettingsIcon },
  ];
  const go = (v: View) => { setView(v); window.scrollTo({ top: 0 }); };
  const sideNavRef = useRef<any>(null);
  const [navInd, setNavInd] = useState({ top: 0, height: 0, visible: false });
  useLayoutEffect(() => {
    const update = () => {
      const nav = sideNavRef.current; if (!nav) return;
      const active = nav.querySelector('[aria-current="page"]') as HTMLElement | null;
      if (active) setNavInd({ top: active.offsetTop, height: active.offsetHeight, visible: true });
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [view]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div data-safe-area-inset-root="true" className={`min-h-screen bg-[var(--warm)] overflow-x-clip ${settings.lowBandwidth ? "low-bandwidth" : ""}`} style={{ boxSizing: "border-box", paddingTop: "var(--safe-area-inset-top)" }}>
      <LeavingContext.Provider value={leaving}>
      {loading ? <LoadingSkeleton /> : !settings.ageConfirmed ? (
        <AgeGate onConfirm={() => persistSettings({ ...settings, ageConfirmed: true })} setLegal={setLegal} />
      ) : !settings.onboarded ? (
        <Onboarding settings={settings} finish={(focus?: string) => persistSettings({ ...settings, onboarded: true, ...(focus ? { focusArea: focus } : {}) })}
          createItem={createItem} currencySymbol={CURRENCIES[settings.currencyCode || "NGN"] || "₦"} />
      ) : (<>
      <div className="flex min-h-screen">
        {/* sidebar */}
        <aside className="hidden lg:flex w-72 shrink-0 flex-col bg-[var(--navy)] text-white sticky top-0 h-screen" style={{ top: "var(--safe-area-inset-top)" }}>
          <div className="flex items-center gap-3 px-6 pt-7 pb-2">
            <Logo />
            <div>
              <p className="text-lg font-extrabold tracking-[0.18em] leading-none">PHRONA</p>
              <p className="text-[11px] text-[var(--teal)] mt-1">Intelligence for Everyday Life</p>
            </div>
          </div>
          <p className="px-6 pb-1 text-[11px] font-extrabold tracking-[0.22em] text-white">ANTICIPATE. PROTECT. ACCOMPLISH.</p>
          <p className="px-6 pb-5 text-xs text-slate-400 serif italic">φρόνησις — practical wisdom. Nothing important should slip through the cracks.</p>
          <nav aria-label="Main" ref={sideNavRef} className="relative flex-1 overflow-y-auto px-3 space-y-1">
            <span aria-hidden="true" className="nav-ind pointer-events-none absolute left-3 right-3 rounded-xl bg-[var(--deep)] shadow-inner" style={{ top: navInd.top, height: navInd.height, opacity: navInd.visible ? 1 : 0 }} />
            {NAV.map(n => (
              <button key={n.id} onClick={() => go(n.id)} aria-current={view === n.id ? "page" : undefined}
                className={`group relative flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-left transition-all duration-200 ${view === n.id ? "text-white" : "text-slate-300 hover:bg-white/5 hover:translate-x-0.5"}`}>
                <n.icon size={18} className={`transition-transform duration-200 group-hover:translate-x-0.5 ${view === n.id ? "text-[var(--teal)]" : ""}`} />
                <span className="flex-1 min-w-0">{n.label}</span>
                {n.badge ? <span key={n.badge} className="badge-pop rounded-full bg-[var(--emerald)] px-2 py-0.5 text-[11px] font-bold">{n.badge}</span> : null}
              </button>
            ))}
          </nav>
          <div className="p-4">
            <button onClick={() => openNew()} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--emerald)] py-3 font-bold hover:opacity-90"><Plus size={18} /> Quick Add</button>
            <div className="mt-4 flex items-center gap-2.5 px-1">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--deep)] text-sm font-bold text-[var(--teal)]">{(settings.name || "P").slice(0, 1).toUpperCase()}</span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{settings.signedIn ? settings.name || "Your account" : "Prototype account"}</p>
                <p className="truncate text-xs text-slate-400">{settings.signedIn ? settings.email : "Not signed in"}</p>
              </div>
            </div>
          </div>
        </aside>

        {/* main column */}
        <div className="flex-1 min-w-0">
          <header data-safe-area-sticky-top="true" className="sticky z-30 border-b border-[var(--line)] bg-[var(--warm)]/90 backdrop-blur lg:hidden" style={{ top: "var(--safe-area-inset-top)" }}>
            <div className="flex items-center gap-2.5 px-4 py-3">
              <Logo size={30} />
              <div className="flex-1 min-w-0">
                <p className="font-extrabold tracking-[0.16em] leading-none">PHRONA</p>
                <p className="text-[11px] text-[var(--grey)]">Anticipate. Protect. Accomplish.</p>
              </div>
              <button onClick={() => go("notifications")} aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} className="relative rounded-xl border border-[var(--line)] bg-white p-2.5">
                <Bell size={18} />{unread > 0 && <span key={unread} className="badge-pop absolute -right-1 -top-1 rounded-full bg-[var(--emerald)] px-1.5 text-[10px] font-bold text-white">{unread}</span>}
              </button>
              <button onClick={() => openNew()} className={btnPrimary}><Plus size={16} /> Add</button>
            </div>

          </header>

          <main className="mx-auto w-full max-w-5xl px-4 sm:px-6 lg:px-10 py-6 lg:py-9 pb-28 lg:pb-12">
            {!online && <p role="status" className="mb-4 flex items-start gap-2 rounded-xl bg-[var(--navy)] px-4 py-3 text-[13px] font-semibold text-white"><WifiOff size={16} className="mt-0.5 shrink-0 text-[var(--teal)]" /> You're offline. You can keep reading what's already loaded; new changes may not save until your connection returns — PHRONA will tell you if a save doesn't go through.</p>}
            {storageNote && <p role="status" className="mb-4 rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-[13px] text-amber-800">{storageNote}</p>}
            <GlobalSearch items={items} goals={goals} go={go} openEdit={openEdit} />
            {loading ? <p className="py-16 text-center text-sm text-[var(--grey)]">Loading your responsibilities…</p> : (
              <div key={view} className="view-enter">
                {view === "dashboard" && <Dashboard {...{ greeting, settings, items, goals, open, overdue, dueToday, upcoming, completed, byKind, go, openNew, toggleDone, openEdit, hasDemo, notifs }} />}
                {view === "responsibilities" && <Responsibilities items={byKind("responsibility")} categories={allCategories} contexts={contexts} settings={settings} persistSettings={persistSettings} saveContext={saveContext} deleteContext={deleteContext} resetPersonalisation={resetPersonalisation} {...{ openNew, openEdit, toggleDone, snooze }} askDelete={(it: Item) => setConfirm({ title: "Delete responsibility?", body: `“${it.title}” will be permanently removed.`, actionLabel: "Delete", run: () => beginDelete(it) })} />}
                {view === "assistant" && <Assistant createItem={createItem} go={go} items={items} goals={goals} saveGoal={saveGoal} settings={settings} contexts={contexts} submitFeedback={submitFeedback} />}
                {view === "goals" && <Goals goals={goals} saveGoal={saveGoal} createItem={createItem} go={go} askDelete={(g: Goal) => setConfirm({ title: "Delete goal?", body: `“${g.title}” and its milestones will be permanently removed.`, actionLabel: "Delete", run: () => deleteGoal(g) })} />}
                {view === "commitments" && <Commitments items={byKind("commitment")} {...{ openNew, openEdit, toggleDone }} askDelete={(it: Item) => setConfirm({ title: "Delete commitment?", body: `“${it.title}” will be permanently removed.`, actionLabel: "Delete", run: () => beginDelete(it) })} />}
                {view === "finance" && <Finance items={byKind("finance")} currencySymbol={CURRENCIES[settings.currencyCode || "NGN"] || "₦"} {...{ openNew, openEdit, toggleDone }} askDelete={(it: Item) => setConfirm({ title: "Delete obligation?", body: `“${it.title}” will be permanently removed. No payment will be made.`, actionLabel: "Delete", run: () => beginDelete(it) })} />}
                {view === "documents" && <Documents items={byKind("document")} {...{ openNew, openEdit }} askDelete={(it: Item) => setConfirm({ title: "Delete document record?", body: `“${it.title}” will be permanently removed.`, actionLabel: "Delete", run: () => beginDelete(it) })} />}
                {view === "notifications" && <Notifications notifs={notifs} settings={settings} persistSettings={persistSettings} go={go} />}
                {view === "insights" && <Insights {...{ items, open, overdue, completed, go, openNew, goals }} />}
                {view === "settings" && <SettingsView {...{ settings, persistSettings, items, goals, feedbacks, submitFeedback, deleteFeedback, hasDemo, showToast, setAuthMode, setLegal, contexts, saveContext, deleteContext, resetPersonalisation }}
                  clearDemo={() => { setDemo([]); setDemoGoalList([]); setDemoContextList([]); persistSettings({ ...settings, demoCleared: true }); showToast("Demonstration data cleared."); }}
                  deleteAll={() => setConfirm({ title: "Delete all data?", body: "Every responsibility, commitment, obligation and document record will be permanently deleted. This cannot be undone.", actionLabel: "Delete everything", run: async () => {
                    const real = [...realItems, ...realGoals, ...realContexts, ...feedbacks].filter(i => !i.id.startsWith("local-"));
                    let deleted = 0; let error: string | null = null;
                    try { for (const it of real) { await api("records.delete", { collection: COLLECTION, id: it.id }); deleted++; } }
                    catch (e: any) { error = e?.message || String(e); }
                    setRealItems([]); setRealGoals([]); setRealContexts([]); setFeedbacks([]); setDemo([]); setDemoGoalList([]); setDemoContextList([]); persistSettings({ ...settings, demoCleared: true, readKeys: [] });
                    showToast(error ? `Deleted ${deleted}; ${real.length - deleted} could not be deleted. ${maskedError("deleteAll", error)}` : "All data deleted.");
                  } })} />}
              </div>
            )}
          </main>
        </div>
      </div>

      {/* mobile bottom navigation */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--line)] bg-white/95 backdrop-blur lg:hidden">
        <div className="grid grid-cols-5 px-1 pb-[env(safe-area-inset-bottom)]">
          {NAV.slice(0, 3).map(n => (
            <button key={n.id} onClick={() => go(n.id)} aria-current={view === n.id ? "page" : undefined}
              className={`relative flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-bold ${view === n.id ? "text-[var(--emerald)]" : "text-slate-500"}`}>
              <n.icon size={20} />{n.label}
              {n.badge ? <span className="badge-pop absolute right-3 top-1 rounded-full bg-[var(--emerald)] px-1.5 text-[10px] font-bold text-white">{n.badge}</span> : null}
            </button>
          ))}
          <button onClick={() => openNew()} aria-label="Quick add" className="flex flex-col items-center gap-0.5 py-2 text-[11px] font-bold text-slate-500">
            <span className="fab-pulse flex h-9 w-9 items-center justify-center rounded-full bg-[var(--emerald)] text-white shadow-lg shadow-emerald-600/30"><Plus size={20} /></span>Add
          </button>
          <button onClick={() => setMoreOpen(true)} aria-haspopup="dialog" className={`relative flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-bold ${NAV.slice(3).some(n => n.id === view) ? "text-[var(--emerald)]" : "text-slate-500"}`}>
            <MoreHorizontal size={20} />More
            {unread > 0 && <span className="badge-pop absolute right-3 top-1 rounded-full bg-[var(--emerald)] px-1.5 text-[10px] font-bold text-white">{unread}</span>}
          </button>
        </div>
      </nav>
      {moreOpen && (
        <div role="dialog" aria-modal="true" aria-label="More sections" className="fixed inset-0 z-50 overflow-y-auto bg-[var(--navy)]/60 backdrop-blur-sm px-3 pb-0 pt-[max(1rem,var(--safe-area-inset-top))] lg:hidden">
          <div className="flex min-h-full items-end justify-center">
            <div className="rise w-full max-w-md rounded-t-3xl bg-white p-5 pb-8 shadow-2xl">
              <div className="mb-3 flex items-center justify-between"><h2 className="font-extrabold">More of PHRONA</h2>
                <button onClick={() => setMoreOpen(false)} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={20} /></button></div>
              <div className="grid grid-cols-2 gap-2">
                {NAV.slice(3).map(n => (
                  <button key={n.id} onClick={() => { setMoreOpen(false); go(n.id); }} aria-current={view === n.id ? "page" : undefined}
                    className={`flex items-center gap-2.5 rounded-2xl px-3.5 py-3.5 text-left text-sm font-bold ${view === n.id ? "bg-[var(--navy)] text-white" : "bg-slate-50 text-slate-700"}`}>
                    <n.icon size={18} className={view === n.id ? "text-[var(--teal)]" : "text-[var(--emerald)]"} />
                    <span className="flex-1">{n.label}</span>
                    {n.badge ? <span className="rounded-full bg-[var(--emerald)] px-1.5 text-[10px] font-bold text-white">{n.badge}</span> : null}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      </>)}

      {!loading && settings.ageConfirmed && settings.consent === "unknown" && (
        <div role="region" aria-label="Privacy consent" className="toast fixed bottom-0 inset-x-0 z-40 px-3 pb-24 sm:px-6 lg:pb-5">
          <div className="mx-auto max-w-3xl rounded-3xl border border-[var(--line)] bg-white p-5 shadow-2xl">
            <h2 className="font-extrabold">Your privacy, your choice</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">PHRONA works fully without tracking. Nothing is tracked or stored for analytics unless you accept — and you can change your mind any time in Settings → Privacy. Read our <button onClick={() => setLegal("privacy")} className="font-bold text-[var(--emerald)] underline">Privacy Policy</button>.</p>
            <div className="mt-4 flex flex-col sm:flex-row gap-2">
              <button onClick={() => { persistSettings({ ...settings, consent: "accepted" }); showToast("Thanks — optional analytics consent recorded. Nothing is collected in this prototype."); }} className={btnPrimary + " flex-1 justify-center !py-3"}>Accept optional analytics</button>
              <button onClick={() => { persistSettings({ ...settings, consent: "declined", privacy: { ...settings.privacy, analytics: false } }); showToast("Declined — no tracking. PHRONA works exactly the same."); }} className={btnGhost + " flex-1 justify-center !py-3"}>Decline — no tracking</button>
            </div>
          </div>
        </div>
      )}
      {legal && <LegalModal doc={legal} setLegal={setLegal} close={() => setLegal(null)} />}

      {form && <ItemForm form={form} categories={allCategories} close={() => setForm(null)}
        save={async (draft) => {
          if (form.isNew) await createItem(draft);
          else { const orig = items.find(i => i.id === draft.id); if (orig) await updateItem(orig, draft, `Saved “${draft.title}”.`); }
          setForm(null);
        }} />}
      {confirm && <ConfirmModal {...confirm} close={() => setConfirm(null)} />}
      {authMode && <AuthModal mode={authMode} setMode={setAuthMode} setLegal={setLegal} close={() => setAuthMode(null)}
        done={(name, email) => { persistSettings({ ...settings, name: name || settings.name, email, signedIn: true }); setAuthMode(null); showToast("Prototype sign-in complete — no real account was created."); }} />}
      {toast && <div role="status" className={`${toastOut ? "toast-c-out" : "toast-c"} fixed bottom-24 lg:bottom-6 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-2xl bg-[var(--navy)] px-5 py-3.5 text-sm font-semibold text-white shadow-2xl flex items-start gap-2.5`}>
        <BadgeCheck size={18} className="mt-0.5 shrink-0 text-[var(--teal)]" /><span className="[overflow-wrap:anywhere]">{toast}</span></div>}
      </LeavingContext.Provider>
    </div>
  );
}

/* ---------------- age gate, skeleton, legal ---------------- */
function LoadingSkeleton() {
  return <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 py-10" aria-busy="true" aria-label="Loading PHRONA">
    <div className="skeleton h-10 w-64 max-w-full rounded-2xl" />
    <div className="skeleton mt-6 h-52 rounded-3xl" />
    <div className="mt-6 grid gap-4 sm:grid-cols-2"><div className="skeleton h-36 rounded-3xl" /><div className="skeleton h-36 rounded-3xl" /></div>
    <p className="mt-5 text-sm text-[var(--grey)]">Loading your responsibilities…</p>
  </div>;
}
function AgeGate({ onConfirm, setLegal }: any) {
  const [dob, setDob] = useState("");
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState(false);
  const submit = () => {
    if (!validDate(dob) || !dob) { setError("Please enter your date of birth so we can check you're 13 or older."); return; }
    const birth = new Date(dob + "T00:00:00"); const now = new Date();
    let age = now.getFullYear() - birth.getFullYear();
    if (now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate())) age--;
    if (age > 130) { setError("That date doesn't look right — please check it."); return; }
    if (age < 13) { setDob(""); setBlocked(true); return; } // save nothing
    setDob(""); onConfirm(); // only a 13+ boolean is stored, never the DOB
  };
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center px-4 py-10">
      <div className="rise rounded-[2rem] border border-[var(--line)] bg-white p-7 sm:p-9 shadow-xl">
        <div className="flex items-center gap-3"><Logo size={42} />
          <div><p className="text-xl font-extrabold tracking-[0.18em] leading-none">PHRONA</p>
          <p className="mt-1 text-xs text-slate-500">Intelligence for Everyday Life</p></div></div>
        {blocked ? <>
          <h1 className="mt-7 text-2xl font-extrabold tracking-tight">PHRONA is for ages 13 and up</h1>
          <p className="mt-3 leading-relaxed text-slate-600">Thanks for checking. Because you're under 13, we can't let you use PHRONA yet — and we haven't saved anything about you, including your date of birth.</p>
          <p className="mt-3 leading-relaxed text-slate-600">Ask a parent or guardian to help you keep track of things in the meantime. We'll be here when you're older.</p>
          <button onClick={() => { setBlocked(false); setError(""); }} className="mt-6 text-sm font-bold text-[var(--emerald)] underline">I entered the wrong date</button>
        </> : <>
          <h1 className="mt-7 text-2xl font-extrabold tracking-tight">First, a quick age check</h1>
          <p className="mt-3 leading-relaxed text-slate-600">PHRONA is for people aged 13 and over. Enter your date of birth to continue — it is checked on this device only and is <strong>never saved</strong>. We store only a yes/no “13 or older” confirmation.</p>
          <div className="mt-6">
            <label className={labelCls} htmlFor="age-dob">Date of birth</label>
            <input id="age-dob" type="date" className={inputCls + " !py-3.5 text-base"} value={dob} max={todayISO()}
              onChange={e => { setDob(e.target.value); setError(""); }}
              onKeyDown={e => { if (e.key === "Enter") submit(); }} autoComplete="bday" />
          </div>
          {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">{error}</p>}
          <button onClick={submit} className={btnPrimary + " mt-5 w-full justify-center !py-3.5 text-base"}>Continue</button>
          <p className="mt-5 text-[13px] leading-relaxed text-slate-500">By continuing you agree to our{" "}
            <button onClick={() => setLegal("terms")} className="font-bold text-[var(--emerald)] underline">Terms of Use</button>{" "}and{" "}
            <button onClick={() => setLegal("privacy")} className="font-bold text-[var(--emerald)] underline">Privacy Policy</button>.</p>
        </>}
      </div>
    </main>
  );
}
function LegalModal({ doc, setLegal, close }: any) {
  const privacy: [string, string][] = [
    ["What we collect", "Only what you type into PHRONA: responsibilities, commitments, financial obligations (amounts and due dates — never bank details), document expiry dates (never document numbers), your display name and email if you add them, and your preferences. We store a yes/no confirmation that you are 13 or older; we never store your date of birth."],
    ["Why we collect it", "Solely to show you your own responsibilities, deadlines, reminders and insights. Nothing else."],
    ["What we never do", "We do not sell your data. We do not use it for advertising. PHRONA cannot read your messages, email or bank accounts, and never asks for passwords to other services."],
    ["Analytics & consent", "No tracking or analytics runs before you tap Accept on the consent banner. Declining changes nothing about how PHRONA works, and you can change your choice any time in Settings → Privacy. In this prototype, no analytics are collected at all."],
    ["Where data lives (prototype status)", "Records are saved through this app's shared storage so they survive reloads. There are no per-user accounts isolating data yet, so anyone with this app's link can view and edit its records. Please don't store sensitive information until real accounts with per-user isolation are live."],
    ["Retention", "Your records stay until you delete them. Deleting an item, clearing demonstration data, or using Delete all data in Settings removes them."],
    ["Your rights", "Export everything as JSON or delete everything, any time, from Settings → Your data — no need to ask us."],
    ["Children's privacy", "PHRONA is for ages 13 and over. The age check happens on your device; if you are under 13, nothing about you is saved."],
    ["Security", "Inputs are validated and sanitised, user text is never rendered as HTML, and errors shown to you are generic with a reference ID. Backend protections required before public launch are listed honestly in Settings → Launch Readiness. We claim no security certifications."],
    ["Contact", "Privacy questions: privacy@phrona.example (placeholder — replace with a monitored address before launch)."],
  ];
  const terms: [string, string][] = [
    ["The service", "PHRONA helps you organise responsibilities, commitments, financial obligations and document expiry dates, and surfaces reminders from your own records. It does not make payments, access bank accounts, or read your messages."],
    ["Eligibility", "You must be 13 or older to use PHRONA. One account per email address; disposable email addresses are not accepted."],
    ["Prototype status", "This is a prototype. Sign-up, login and password recovery are interface demonstrations — there is no real authentication backend yet, and records are shared with anyone who has the app link. Don't store sensitive information."],
    ["Your responsibilities", "Enter accurate dates and amounts, keep your own backups via Export, and don't enter other people's private information without their permission. PHRONA's reminders are only as good as the data you give it — always verify critical deadlines yourself."],
    ["Subscriptions", "Free is available now. Premium and Family prices shown are placeholders until a payment provider is integrated; no charge can be made in this prototype. When paid plans launch: subscriptions auto-renew each period, you can cancel any time, and access continues until the end of the paid period."],
    ["Acceptable use", "Don't attempt to break, overload or gain unauthorised access to the service, upload malicious content (uploads are disabled), or use PHRONA for anything unlawful."],
    ["Liability", "PHRONA is provided “as is” during the prototype phase. To the extent permitted by law, we are not liable for missed deadlines or losses arising from reliance on reminders. This section requires legal review before launch."],
    ["Changes", "We may update these terms; material changes will be announced in the app before they take effect."],
    ["Contact", "Questions: support@phrona.example (placeholder — replace before launch)."],
  ];
  const sections = doc === "privacy" ? privacy : terms;
  return <Overlay label={doc === "privacy" ? "Privacy Policy" : "Terms of Use"}>
    <div className="rise w-full max-w-2xl rounded-3xl bg-white p-6 sm:p-8 shadow-2xl">
      <div className="flex items-start justify-between gap-3">
        <div><h2 className="text-2xl font-extrabold tracking-tight">{doc === "privacy" ? "Privacy Policy" : "Terms of Use"}</h2>
          <p className="mt-1 text-sm text-[var(--grey)]">Last updated: {new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })} · Prototype draft — requires legal review before public launch.</p></div>
        <button onClick={close} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={20} /></button>
      </div>
      <div className="mt-4 flex gap-1.5">
        {(["privacy", "terms"] as const).map(d => <button key={d} onClick={() => setLegal(d)} aria-pressed={doc === d}
          className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${doc === d ? "bg-[var(--navy)] text-white" : "bg-slate-100 text-slate-600"}`}>{d === "privacy" ? "Privacy Policy" : "Terms of Use"}</button>)}
      </div>
      <div className="mt-5 space-y-5">
        {sections.map(([h, b]) => <section key={h}><h3 className="font-extrabold">{h}</h3><p className="mt-1 text-[15px] leading-relaxed text-slate-600">{b}</p></section>)}
      </div>
      <button onClick={close} className={btnPrimary + " mt-7 w-full justify-center !py-3"}>Done</button>
    </div>
  </Overlay>;
}

/* ---------------- shared item row ---------------- */
function ItemRow({ it, toggleDone, openEdit, askDelete, snooze, extra }: any) {
  const leaving = useContext(LeavingContext);
  const done = it.status === "completed";
  const od = isOverdue(it);
  const CatIcon = CAT_ICON[it.category || "Other"] || ListChecks;
  return (
    <div className={`lift flex items-start gap-3 rounded-2xl border bg-white p-4 shadow-sm ${od ? "border-red-200" : "border-[var(--line)]"}${leaving.has(it.id) ? " item-leaving" : ""}`}>
      {toggleDone && (
        <button onClick={() => toggleDone(it)} aria-label={done ? `Reopen ${it.title}` : it.kind === "finance" ? `Mark ${it.title} paid` : `Complete ${it.title}`}
          aria-pressed={done}
          className="-m-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full">
          <span className={`flex h-6 w-6 items-center justify-center rounded-full border-2 transition ${done ? "border-[var(--emerald)] bg-[var(--emerald)] text-white" : "border-slate-400 text-transparent hover:border-[var(--emerald)]"}`}>
            {done ? <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path className="check-path" d="M2.5 7.5 L5.5 10.5 L11.5 3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg> : <Check size={14} strokeWidth={3} />}
          </span>
        </button>
      )}
      <div className="flex-1 min-w-0">
        <p className={`font-semibold [overflow-wrap:anywhere] ${done ? "line-through text-[var(--grey)]" : ""}`}>{it.title}</p>
        {it.description && <p className="mt-0.5 text-sm text-slate-500 [overflow-wrap:anywhere]">{it.description}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <Badge tone={od ? "red" : diffDays(it.dueDate) === 0 && !done ? "amber" : "grey"}><Clock size={11} />{dueLabel(it)}</Badge>
          {it.category && it.kind === "responsibility" && <Badge tone="teal"><CatIcon size={11} />{it.category}</Badge>}
          {it.subtype && <Badge tone="teal">{it.subtype}</Badge>}
          {!done && <PriorityBadge p={it.priority} />}
          {it.person && <Badge>{it.kind === "commitment" ? "To: " : ""}{it.person}</Badge>}
          {it.recurring && it.recurring !== "None" && <Badge><RotateCcw size={11} />{it.recurring}</Badge>}
          {it.reminderType && it.reminderType !== "Standard" && <Badge tone="teal">{it.reminderType} reminder</Badge>}
          {it.demo && <Badge tone="navy">Demo</Badge>}
          {extra}
        </div>
        {it.notes && <p className="mt-1.5 text-[13px] text-slate-400 [overflow-wrap:anywhere]">{it.notes}</p>}
      </div>
      {it.kind === "finance" && <p className={`shrink-0 font-extrabold ${done ? "text-[var(--grey)] line-through" : ""}`}>{money(it)}</p>}
      <div className="flex shrink-0 flex-col sm:flex-row gap-1">
        {snooze && !done && <button onClick={() => snooze(it)} aria-label={`Postpone ${it.title} by a day`} title="Postpone a day" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Clock size={16} /></button>}
        {openEdit && <button onClick={() => openEdit(it)} aria-label={`Edit ${it.title}`} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Pencil size={16} /></button>}
        {askDelete && <button onClick={() => askDelete(it)} aria-label={`Delete ${it.title}`} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={16} /></button>}
      </div>
    </div>
  );
}
function SectionTitle({ children, action }: any) {
  return <div className="mb-3 flex items-center justify-between gap-3">
    <h2 className="text-base font-extrabold tracking-tight">{children}</h2>{action}</div>;
}

/* Search across responsibilities, commitments, documents (and finance/goals). */
function GlobalSearch({ items, goals, go, openEdit }: any) {
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const kindView: Record<string, View> = { responsibility: "responsibilities", commitment: "commitments", document: "documents", finance: "finance" };
  const kindLabel: Record<string, string> = { responsibility: "Responsibility", commitment: "Commitment", document: "Document", finance: "Finance" };
  const itemHits = query ? items.filter((it: Item) =>
    (it.title + " " + (it.description || "") + " " + (it.person || "") + " " + (it.category || "") + " " + (it.subtype || "") + " " + (it.notes || "")).toLowerCase().includes(query)).slice(0, 8) : [];
  const goalHits = query ? goals.filter((g: Goal) => (g.title + " " + (g.why || "") + " " + (g.nextAction || "")).toLowerCase().includes(query)).slice(0, 3) : [];
  return (
    <div className="relative mb-6">
      <label className="relative block">
        <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
        <input value={q} maxLength={100} onChange={e => setQ(e.target.value)}
          onKeyDown={e => { if (e.key === "Escape") setQ(""); }}
          placeholder="Search responsibilities, commitments, documents…" aria-label="Search responsibilities, commitments and documents"
          className={inputCls + " !rounded-2xl !py-3 pl-10 pr-12 shadow-sm"} />
        {q && <button type="button" onClick={() => setQ("")} aria-label="Clear search" className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"><X size={18} /></button>}
      </label>
      {query && (
        <div className="preview-in mt-2 overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-lg" role="region" aria-label="Search results">
          {itemHits.length || goalHits.length ? <>
            <p className="px-4 pt-3 text-xs font-extrabold uppercase tracking-widest text-[var(--grey)]" role="status">
              {itemHits.length + goalHits.length} result{itemHits.length + goalHits.length === 1 ? "" : "s"} for “{q.trim()}”</p>
            <ul className="divide-y divide-[var(--line)]">
              {itemHits.map((it: Item) => (
                <li key={it.id}>
                  <button onClick={() => { go(kindView[it.kind]); openEdit(it); setQ(""); }}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-teal-50"
                    aria-label={`Open ${kindLabel[it.kind]}: ${it.title}`}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{it.title}</span>
                      <span className="block text-[13px] text-slate-500">{dueLabel(it)}{it.person ? ` · ${it.person}` : ""}{it.status === "completed" ? " · Completed" : ""}</span>
                    </span>
                    <Badge tone="teal">{kindLabel[it.kind]}</Badge>{it.demo && <Badge tone="navy">Demo</Badge>}
                    <ChevronRight size={16} className="shrink-0 text-slate-400" aria-hidden="true" />
                  </button>
                </li>
              ))}
              {goalHits.map((g: Goal) => (
                <li key={g.id}>
                  <button onClick={() => { go("goals"); setQ(""); }} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-teal-50" aria-label={`Open goal: ${g.title}`}>
                    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{g.title}</span>
                      <span className="block text-[13px] text-slate-500">{goalProgress(g)}% of milestones{g.targetDate ? ` · target ${fmtDate(g.targetDate)}` : ""}</span></span>
                    <Badge tone="teal">Goal</Badge><ChevronRight size={16} className="shrink-0 text-slate-400" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </> : <p className="px-4 py-4 text-sm text-slate-500" role="status">No matches for “{q.trim()}” in your responsibilities, commitments or documents. Try a name, category or shorter word — or clear the search.</p>}
        </div>
      )}
    </div>
  );
}
function CycleStrip({ dark = false }: { dark?: boolean }) {
  return <ol aria-label="How PHRONA works: capture, understand, organise, anticipate, act, follow through, learn" className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5">
    {CYCLE.map((s, i) => <li key={s} className="cycle-step flex items-center gap-1.5" style={{ animationDelay: `${i * 90}ms` }}>
      <span className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide ${dark ? "bg-white/10 text-[var(--teal)]" : "bg-teal-50 text-teal-800"}`}>{s}</span>
      {i < CYCLE.length - 1 && <ChevronRight size={12} className={dark ? "text-slate-500" : "text-slate-300"} aria-hidden="true" />}
    </li>)}
  </ol>;
}

/* ---------------- onboarding (short, skippable, once) ---------------- */
function Onboarding({ finish, createItem, currencySymbol }: any) {
  const [step, setStep] = useState(0);
  const [focus, setFocus] = useState("");
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const focuses = ["Work responsibilities", "Family & commitments", "Bills & money", "Documents & admin", "Goals & projects", "A bit of everything"];
  const organise = () => { const t = cleanText(text, 300); if (t) setPreview(parseMessage(t)); };
  const addAndFinish = async () => {
    if (!preview) { finish(focus); return; }
    const { item, error } = sanitizeItem({ ...preview.draft, currency: currencySymbol });
    if (error) { setPreview({ ...preview, notes: [...preview.notes, error] }); return; }
    setBusy(true); await createItem(item); setBusy(false); finish(focus);
  };
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center px-4 py-10">
      <div className="rise overflow-hidden rounded-[2rem] border border-[var(--line)] bg-white shadow-xl">
        <div className="ambient p-7 text-white sm:p-8">
          <div className="flex items-center gap-3"><Logo size={42} />
            <div><p className="text-xl font-extrabold tracking-[0.18em] leading-none">PHRONA</p>
            <p className="mt-1 text-[11px] font-extrabold tracking-[0.2em] text-[var(--teal)]">ANTICIPATE. PROTECT. ACCOMPLISH.</p></div></div>
          <h1 className="mt-6 text-2xl font-extrabold tracking-tight">Nothing important should slip through the cracks.</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">A 30-second start. No long questionnaire, no permissions asked upfront — skip any step.</p>
          <div className="mt-5"><CycleStrip dark /></div>
        </div>
        <div className="p-7 sm:p-8">
          <div className="mb-5 flex gap-1.5" aria-label={`Step ${step + 1} of 3`}>
            {[0, 1, 2].map(i => <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${i <= step ? "bg-[var(--emerald)]" : "bg-slate-200"}`} />)}
          </div>
          {step === 0 && <div className="msg-in">
            <h2 className="text-lg font-extrabold">What would you most like help managing?</h2>
            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {focuses.map(f => <button key={f} onClick={() => setFocus(f)} aria-pressed={focus === f}
                className={`rounded-2xl px-4 py-3 text-left text-sm font-bold ${focus === f ? "bg-[var(--navy)] text-white" : "bg-slate-50 text-slate-700 hover:bg-teal-50"}`}>{f}</button>)}
            </div>
            <button onClick={() => setStep(1)} className={btnPrimary + " mt-5 w-full justify-center !py-3.5"}>Continue</button>
          </div>}
          {step === 1 && <div className="msg-in">
            <h2 className="text-lg font-extrabold">Describe one real responsibility</h2>
            <p className="mt-1.5 text-sm text-slate-500">In your own words — PHRONA will organise it and show you before saving anything.</p>
            <label className="sr-only" htmlFor="ob-text">One real responsibility</label>
            <textarea id="ob-text" rows={3} maxLength={300} className={inputCls + " mt-4"} value={text} onChange={e => { setText(e.target.value); setPreview(null); }}
              placeholder="e.g. My rent is due in 10 days and I need to renew my passport" />
            {!preview
              ? <button onClick={organise} disabled={!text.trim()} className={btnPrimary + " mt-4 w-full justify-center !py-3.5"}><Sparkles size={16} /> Show me how PHRONA organises it</button>
              : <div className="preview-in mt-4 rounded-2xl border-2 border-[var(--emerald)]/40 bg-teal-50/50 p-4">
                  <p className="font-extrabold [overflow-wrap:anywhere]">{preview.draft.title}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Badge tone="teal">{preview.draft.kind}</Badge>
                    <Badge>{preview.draft.dueDate ? fmtDate(preview.draft.dueDate) : "Date to add — never invented"}</Badge>
                    <Badge>{preview.draft.category}</Badge>
                  </div>
                  <ul className="mt-2.5 space-y-1 text-[13px] text-slate-500">{preview.notes.map((n: string) => <li key={n}>• {n}</li>)}</ul>
                  <button onClick={() => setStep(2)} className={btnPrimary + " mt-4 w-full justify-center !py-3"}>Looks right — continue</button>
                </div>}
            <button onClick={() => setStep(2)} className="mt-3 w-full text-center text-sm font-bold text-slate-500">Skip this step</button>
          </div>}
          {step === 2 && <div className="msg-in">
            <h2 className="text-lg font-extrabold">Reminders that respect your attention</h2>
            <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-slate-600">
              <li><strong>Anticipate:</strong> Today surfaces what's overdue, due soon, expiring or conflicting — capped, prioritised, explained.</li>
              <li><strong>Protect:</strong> confirmed risks are labelled separately from potential ones. No manufactured urgency.</li>
              <li><strong>Accomplish:</strong> every alert comes with a next step. Quiet hours and frequency are yours to set in Settings.</li>
            </ul>
            <button onClick={addAndFinish} disabled={busy} className={btnPrimary + " mt-5 w-full justify-center !py-3.5"}>
              {busy ? "Saving…" : preview ? "Add my responsibility & open Today" : "Open Today"}</button>
          </div>}
          <button onClick={() => finish()} className="mt-5 w-full text-center text-sm font-semibold text-slate-400">Skip setup entirely</button>
        </div>
      </div>
    </main>
  );
}

/* ---------------- personal context intelligence ---------------- */
function ContextPanel({ contexts, settings, persistSettings, saveContext, deleteContext, resetPersonalisation }: any) {
  const [draft, setDraft] = useState<ContextEntry>({ id: "", label: "", detail: "", type: "Confirmed", group: "Person" });
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState("");
  const tone: Record<string, string> = { Confirmed: "green", Preference: "teal", Temporary: "amber", Inferred: "amber", Uncertain: "red" };
  const submit = async () => {
    if (!cleanText(draft.label, 80)) { setError("Give it a short label, e.g. a person's name or “Reminder style”."); return; }
    setError(""); await saveContext(draft);
    setDraft({ id: "", label: "", detail: "", type: "Confirmed", group: "Person" }); setEditing(null);
  };
  return <div>
    <p className="text-sm leading-relaxed text-slate-600">What PHRONA remembers about your life — people, preferences and routines. Every entry is labelled by how certain it is. <strong>Inferred or uncertain entries are never treated as facts.</strong> Inspect, correct or delete anything; nothing here is used to train models.</p>
    <div className="mt-4 flex items-center justify-between gap-4 rounded-2xl bg-slate-50 px-4 py-3">
      <div><p className="text-sm font-bold">Memory {settings.memoryOn === false ? "is off" : "is on"}</p>
        <p className="text-[13px] text-slate-500">{settings.memoryOn === false ? "PHRONA won't use remembered context until you turn it back on." : "Remembered context can inform suggestions. You stay in control."}</p></div>
      <Toggle label="Personal memory" on={settings.memoryOn !== false} onChange={v => persistSettings({ ...settings, memoryOn: v })} />
    </div>
    <div className="stagger mt-4 space-y-2.5">
      {contexts.length ? contexts.map((c: ContextEntry) => (
        <div key={c.id} className="flex items-start gap-3 rounded-2xl border border-[var(--line)] bg-white p-4">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-[var(--emerald)]"><Brain size={17} /></span>
          <div className="min-w-0 flex-1">
            <p className="font-bold [overflow-wrap:anywhere]">{c.label}</p>
            {c.detail && <p className="text-sm text-slate-500 [overflow-wrap:anywhere]">{c.detail}</p>}
            <div className="mt-1.5 flex flex-wrap gap-1.5"><Badge tone={tone[c.type]}>{c.type}{c.type === "Inferred" || c.type === "Uncertain" ? " — not a fact" : ""}</Badge><Badge>{c.group}</Badge>{c.demo && <Badge tone="navy">Demo</Badge>}</div>
          </div>
          <div className="flex shrink-0 gap-1">
            <button onClick={() => { setDraft({ ...c }); setEditing(c.id); }} aria-label={`Edit memory ${c.label}`} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><Pencil size={15} /></button>
            <button onClick={() => deleteContext(c)} aria-label={`Forget ${c.label}`} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button>
          </div>
        </div>
      )) : <Empty text="Nothing remembered yet." />}
    </div>
    <div className="mt-5 rounded-2xl border border-dashed border-[var(--line)] p-4">
      <h3 className="text-sm font-extrabold">{editing ? "Edit memory" : "Teach PHRONA something"}</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div><label className={labelCls} htmlFor="ctx-label">Label</label>
          <input id="ctx-label" maxLength={80} className={inputCls} value={draft.label} onChange={e => setDraft({ ...draft, label: e.target.value })} placeholder="e.g. Adaeze, or School run" /></div>
        <div><label className={labelCls} htmlFor="ctx-group">Kind</label>
          <select id="ctx-group" className={inputCls} value={draft.group} onChange={e => setDraft({ ...draft, group: e.target.value })}>
            {["Person", "Preference", "Routine", "Goal", "Important date", "Other"].map(g => <option key={g}>{g}</option>)}</select></div>
        <div className="sm:col-span-2"><label className={labelCls} htmlFor="ctx-detail">Detail</label>
          <input id="ctx-detail" maxLength={300} className={inputCls} value={draft.detail} onChange={e => setDraft({ ...draft, detail: e.target.value })} placeholder="What should PHRONA remember?" /></div>
        <div><label className={labelCls} htmlFor="ctx-type">How certain is this?</label>
          <select id="ctx-type" className={inputCls} value={draft.type} onChange={e => setDraft({ ...draft, type: e.target.value as ContextType })}>
            {(["Confirmed", "Preference", "Temporary", "Inferred", "Uncertain"] as ContextType[]).map(t => <option key={t}>{t}</option>)}</select></div>
      </div>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button onClick={submit} className={btnPrimary}><Check size={15} /> {editing ? "Save memory" : "Remember this"}</button>
        {editing && <button onClick={() => { setEditing(null); setDraft({ id: "", label: "", detail: "", type: "Confirmed", group: "Person" }); }} className={btnGhost}>Cancel</button>}
        <button onClick={resetPersonalisation} className={btn + " border border-red-200 bg-red-50 text-red-700"}><RotateCcw size={15} /> Reset personalisation</button>
      </div>
    </div>
  </div>;
}

/* ---------------- plans & goals ---------------- */
function goalProgress(g: Goal) { return g.milestones.length ? Math.round((g.milestones.filter(m => m.done).length / g.milestones.length) * 100) : 0; }
function Goals({ goals, saveGoal, askDelete, createItem, go }: any) {
  const [form, setForm] = useState<Goal | null>(null);
  const [newStep, setNewStep] = useState<Record<string, string>>({});
  const blankGoal = (): Goal => ({ id: "", title: "", why: "", targetDate: addDays(30), nextAction: "", milestones: [] });
  return <div className="rise">
    <PageHead title="Plans & Goals" sub="Ambitions turned into milestones and one clear next action. Plans can be reassessed and rescheduled any time — progress, not pressure."
      action={<button onClick={() => setForm(blankGoal())} className={btnPrimary}><Plus size={16} /> New goal</button>} />
    <div className="stagger mt-6 grid gap-4 md:grid-cols-2">
      {goals.length ? goals.map((g: Goal) => { const pct = goalProgress(g); const next = g.milestones.find(m => !m.done); return (
        <article key={g.id} className="lift flex flex-col rounded-3xl border border-[var(--line)] bg-white p-6 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-50 text-[var(--emerald)]"><Target size={20} /></span>
            <div className="flex gap-1">
              <button onClick={() => setForm({ ...g, milestones: g.milestones.map(m => ({ ...m })) })} aria-label={`Edit goal ${g.title}`} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><Pencil size={16} /></button>
              <button onClick={() => askDelete(g)} aria-label={`Delete goal ${g.title}`} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={16} /></button>
            </div>
          </div>
          <h2 className="mt-3 text-lg font-extrabold [overflow-wrap:anywhere]">{g.title}</h2>
          {g.why && <p className="mt-0.5 text-sm text-slate-500 [overflow-wrap:anywhere]">{g.why}</p>}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {g.targetDate && <Badge tone={(diffDays(g.targetDate) ?? 99) < 0 ? "amber" : "teal"}><CalendarDays size={11} />Target {fmtDate(g.targetDate)}</Badge>}
            {g.demo && <Badge tone="navy">Demo</Badge>}
          </div>
          <div className="mt-4 flex items-end gap-2"><span className="text-3xl font-extrabold"><AnimatedNumber value={pct} />%</span>
            <span className="pb-1 text-sm text-[var(--grey)]">{g.milestones.filter(m => m.done).length} of {g.milestones.length} milestones</span></div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Progress on ${g.title}`}>
            <div className="goal-bar h-full w-full origin-left rounded-full bg-gradient-to-r from-[var(--emerald)] to-[var(--teal)]" style={{ transform: `scaleX(${pct / 100})` }} /></div>
          <ul className="mt-4 space-y-2">
            {g.milestones.map(m => <li key={m.id} className="flex items-start gap-2.5">
              <button onClick={() => saveGoal({ ...g, milestones: g.milestones.map(x => x.id === m.id ? { ...x, done: !x.done } : x) })}
                aria-label={`${m.done ? "Reopen" : "Complete"} milestone ${m.label}`} aria-pressed={m.done}
                className="-my-2.5 -ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full">
                <span className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${m.done ? "border-[var(--emerald)] bg-[var(--emerald)] text-white" : "border-slate-400 text-transparent hover:border-[var(--emerald)]"}`}>
                  <Check size={12} strokeWidth={3.5} /></span></button>
              <span className={`text-sm [overflow-wrap:anywhere] ${m.done ? "text-[var(--grey)] line-through" : "font-medium"}`}>{m.label}</span>
            </li>)}
          </ul>
          <form className="mt-3 flex gap-2" onSubmit={e => { e.preventDefault(); const label = cleanText(newStep[g.id], 120); if (!label) return;
            saveGoal({ ...g, milestones: [...g.milestones, { id: "m" + Date.now(), label, done: false }] }); setNewStep({ ...newStep, [g.id]: "" }); }}>
            <label className="sr-only" htmlFor={`step-${g.id}`}>Add a milestone to {g.title}</label>
            <input id={`step-${g.id}`} maxLength={120} className={inputCls + " flex-1 !py-2"} placeholder="Add a milestone…" value={newStep[g.id] || ""} onChange={e => setNewStep({ ...newStep, [g.id]: e.target.value })} />
            <button type="submit" className={btnGhost}>Add</button>
          </form>
          {(g.nextAction || next) && <div className="mt-4 rounded-2xl bg-teal-50 px-4 py-3">
            <p className="text-[11px] font-extrabold uppercase tracking-widest text-teal-700">Next action</p>
            <p className="mt-0.5 text-sm font-bold [overflow-wrap:anywhere]">{g.nextAction || next?.label}</p>
            <button onClick={async () => { await createItem({ id: "", kind: "responsibility", title: g.nextAction || next?.label || g.title, category: "Personal", dueDate: addDays(2), priority: "Medium", status: "pending", reminder: "1 day before", reminderType: "Preparation", notes: `From goal: ${g.title}`, snoozeCount: 0 }); go("responsibilities"); }}
              className="mt-2 text-sm font-bold text-[var(--emerald)]">Add to My Life →</button>
          </div>}
          <div className="mt-4 flex flex-wrap gap-2 pt-1">
            <button onClick={() => saveGoal({ ...g, targetDate: addDays(7, new Date((g.targetDate || todayISO()) + "T00:00:00")) })} className={btnGhost}><CalendarDays size={14} /> Move target +1 week</button>
            <button onClick={() => setForm({ ...g, milestones: g.milestones.map(m => ({ ...m })) })} className={btnGhost}><RotateCcw size={14} /> Reassess plan</button>
          </div>
          <p className="mt-2 text-xs text-[var(--grey)]">Life changes — adjusting a target is planning, not falling behind.</p>
        </article>); })
        : <div className="md:col-span-2"><Empty text="No goals yet. Start with one that matters." action={<button onClick={() => setForm(blankGoal())} className={btnPrimary}><Plus size={15} /> Create a goal</button>} /></div>}
    </div>
    {form && <GoalForm goal={form} close={() => setForm(null)} save={async (g: Goal) => { await saveGoal(g); setForm(null); }} />}
  </div>;
}
function GoalForm({ goal, close, save }: any) {
  const [g, setG] = useState<Goal>(goal);
  const [steps, setSteps] = useState(goal.milestones.map((m: Milestone) => m.label).join("\n"));
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!cleanText(g.title, 120)) { setError("Give the goal a title."); return; }
    if (g.targetDate && !validDate(g.targetDate)) { setError("That target date isn't valid."); return; }
    const labels = steps.split("\n").map((s: string) => cleanText(s, 120)).filter(Boolean).slice(0, 30);
    const milestones = labels.map((label: string, i: number) => ({ id: goal.milestones[i]?.label === label ? goal.milestones[i].id : "m" + Date.now() + "-" + i, label, done: goal.milestones.find((m: Milestone) => m.label === label)?.done || false }));
    setBusy(true); await save({ ...g, milestones }); setBusy(false);
  };
  return <Overlay label={goal.id ? "Edit goal" : "New goal"}>
    <div className="rise w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-xl font-extrabold">{goal.id ? "Reassess goal" : "New goal"}</h2>
        <button onClick={close} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={20} /></button>
      </div>
      <div className="mt-4 space-y-3.5">
        <div><label className={labelCls} htmlFor="g-title">Goal *</label>
          <input id="g-title" autoFocus maxLength={120} className={inputCls} value={g.title} onChange={e => setG({ ...g, title: e.target.value })} placeholder="e.g. Save for school fees calmly" /></div>
        <div><label className={labelCls} htmlFor="g-why">Why it matters</label>
          <input id="g-why" maxLength={300} className={inputCls} value={g.why || ""} onChange={e => setG({ ...g, why: e.target.value })} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={labelCls} htmlFor="g-target">Target date</label>
            <input id="g-target" type="date" className={inputCls} value={g.targetDate || ""} onChange={e => setG({ ...g, targetDate: e.target.value })} /></div>
          <div><label className={labelCls} htmlFor="g-next">Linked next action</label>
            <input id="g-next" maxLength={160} className={inputCls} value={g.nextAction || ""} onChange={e => setG({ ...g, nextAction: e.target.value })} placeholder="The very next step" /></div>
        </div>
        <div><label className={labelCls} htmlFor="g-steps">Milestones — one per line</label>
          <textarea id="g-steps" rows={5} className={inputCls} value={steps} onChange={e => setSteps(e.target.value)} placeholder={"First milestone\nSecond milestone\nThird milestone"} /></div>
        {error && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">{error}</p>}
      </div>
      <div className="mt-6 flex gap-2">
        <button onClick={submit} disabled={busy} className={btnPrimary + " flex-1 justify-center !py-3"}>{busy ? "Saving…" : "Save goal"}</button>
        <button onClick={close} className={btnGhost + " !py-3"}>Cancel</button>
      </div>
    </div>
  </Overlay>;
}

/* ---------------- dashboard ---------------- */
function Dashboard(p: any) {
  const { greeting, settings, open, overdue, dueToday, upcoming, completed, byKind, go, openNew, toggleDone, openEdit, hasDemo } = p;
  const commitments = byKind("commitment").filter((i: Item) => i.status !== "completed");
  const docsSoon = byKind("document").filter((i: Item) => { const d = diffDays(i.dueDate); return d !== null && d <= (i.warningDays || 30); });
  const total = open.length + completed.length;
  const pct = total ? Math.round((completed.length / total) * 100) : 0;
  const priorities = [...overdue, ...dueToday.filter((i: Item) => !overdue.includes(i)),
    ...upcoming.filter((i: Item) => i.priority === "High")].slice(0, 5);
  const briefingParts: string[] = [];
  if (overdue.length) briefingParts.push(`${overdue.length} item${overdue.length > 1 ? "s are" : " is"} overdue — start with “${overdue[0].title}”.`);
  if (dueToday.length) briefingParts.push(`${dueToday.length} due today${dueToday[0] ? `, including “${dueToday[0].title}”` : ""}.`);
  if (upcoming.length) briefingParts.push(`${upcoming.length} more land in the next 7 days.`);
  if (docsSoon.length) briefingParts.push(`${docsSoon.map((d: Item) => d.title).join(" and ")} need${docsSoon.length > 1 ? "" : "s"} renewal attention.`);
  if (!briefingParts.length) briefingParts.push("Nothing urgent is pressing. A good moment to plan ahead.");
  const nextUp = upcoming[0];
  if (nextUp && !overdue.length && !dueToday.length) briefingParts.push(`Next deadline: “${nextUp.title}” ${dueLabel(nextUp).toLowerCase()}.`);
  const focusFirst = priorities[0] || nextUp || null;
  const [mounted, setMounted] = useState(false);
  useEffect(() => { const r = requestAnimationFrame(() => setMounted(true)); return () => cancelAnimationFrame(r); }, []);
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(i);
    return { date, label: new Date(date + "T00:00:00").toLocaleDateString(undefined, { weekday: "narrow" }),
      day: new Date(date + "T00:00:00").getDate(),
      count: open.filter((it: Item) => it.dueDate === date).length };
  });
  /* Anticipation + Protection engine: prioritised, explained, capped.
     Confirmed risk = a recorded date has passed / falls inside its warning
     window. Potential risk = a pattern that may become a problem. */
  const viewFor = (it: Item): View => it.kind === "finance" ? "finance" : it.kind === "commitment" ? "commitments" : it.kind === "document" ? "documents" : "responsibilities";
  type Alert = { key: string; score: number; risk: "Confirmed risk" | "Potential risk"; what: string; why: string; when: string; next: string; item?: Item; view: View };
  const alerts: Alert[] = [];
  const alerted = new Set<string>();
  for (const it of [...overdue].sort((a: Item, b: Item) => (a.dueDate || "").localeCompare(b.dueDate || ""))) {
    alerts.push({ key: "od-" + it.id, score: 100 + Math.abs(diffDays(it.dueDate) || 0), risk: "Confirmed risk", item: it, view: viewFor(it),
      what: `Overdue: ${it.title}`, when: dueLabel(it),
      why: it.kind === "finance" ? "An unpaid obligation past its date can attract fees or interruption." : it.kind === "commitment" ? `${it.person || "Someone"} is waiting on this promise.` : "It has passed the date you set, so it will keep competing with newer priorities.",
      next: it.kind === "finance" ? "Mark paid" : "Mark done" });
    alerted.add(it.id);
  }
  for (const it of docsSoon) {
    const d = diffDays(it.dueDate) ?? 0;
    alerts.push({ key: "doc-" + it.id, score: d < 0 ? 98 : 80 - Math.min(30, d), risk: "Confirmed risk", item: it, view: "documents",
      what: d < 0 ? `${it.title} has expired` : `${it.title} expires in ${d} days`, when: `Expiry ${fmtDate(it.dueDate)} · you asked for ${it.warningDays || 30} days' warning`,
      why: "Renewals often take weeks; starting inside your warning window protects travel, cover and compliance.", next: "Open Documents" });
    alerted.add(it.id);
  }
  for (const it of byKind("finance").filter((i: Item) => i.status !== "completed" && !alerted.has(i.id))) {
    const d = diffDays(it.dueDate); if (d === null || d > 3) continue;
    alerts.push({ key: "bill-" + it.id, score: 75 - d * 4, risk: "Confirmed risk", item: it, view: "finance",
      what: `${it.title} — ${money(it)} unpaid`, when: dueLabel(it),
      why: "Paying or preparing before the due date avoids late fees and surprises. PHRONA never pays for you.", next: "Mark paid" });
    alerted.add(it.id);
  }
  for (const it of open.filter((i: Item) => !alerted.has(i.id) && ((i.snoozeCount || 0) >= 2 || (i.kind === "commitment" && (diffDays(i.madeDate) ?? 0) <= -7)))) {
    alerts.push({ key: "neg-" + it.id, score: 55, risk: "Potential risk", item: it, view: viewFor(it),
      what: `Quietly waiting: ${it.title}`, when: `${dueLabel(it)}${it.madeDate ? ` · promised ${fmtDate(it.madeDate)}` : ""}${(it.snoozeCount || 0) ? ` · postponed ${it.snoozeCount}×` : ""}`,
      why: "Repeatedly postponed or long-standing follow-ups are the ones most likely to slip through the cracks.", next: "Review it" });
    alerted.add(it.id);
  }
  const byDate: Record<string, Item[]> = {};
  for (const it of open) { const d = diffDays(it.dueDate); if (it.dueDate && d !== null && d >= 0 && d <= 14) (byDate[it.dueDate] = byDate[it.dueDate] || []).push(it); }
  for (const [date, list] of Object.entries(byDate)) {
    if (list.length < 3) continue;
    alerts.push({ key: "conflict-" + date, score: 50 + list.length, risk: "Potential risk", view: "responsibilities",
      what: `${list.length} things land on ${fmtDate(date)}`, when: list.map(i => i.title).join(" · "),
      why: "A crowded day is where preparation gets squeezed. Moving one item early keeps the day realistic.", next: "Review that day" });
  }
  for (const it of open.filter((i: Item) => !alerted.has(i.id) && i.recurring && i.recurring !== "None")) {
    const d = diffDays(it.dueDate); if (d === null || d < 0 || d > 7) continue;
    alerts.push({ key: "rec-" + it.id, score: 40, risk: "Potential risk", item: it, view: viewFor(it),
      what: `Recurring ${it.recurring.toLowerCase()}: ${it.title}`, when: dueLabel(it),
      why: "Recurring obligations are easy to assume are handled. A quick check keeps the rhythm intact.", next: "Review it" });
  }
  const topAlerts = alerts.sort((a, b) => b.score - a.score).slice(0, 5);

  return (
    <div className="rise space-y-8">
      <div>
        <p className="text-[11px] font-extrabold tracking-[0.24em] text-[var(--emerald)]">TODAY · ANTICIPATE. PROTECT. ACCOMPLISH.</p>
        <h1 className="mt-2 text-3xl sm:text-5xl font-extrabold tracking-tight">
          {(greeting + (settings.name ? `, ${settings.name.split(" ")[0]}` : "") + ".").split(" ").map((w: string, i: number) => (
            <span key={i} className="hero-word" style={{ animationDelay: `${i * 110}ms` }}>{w}{i < greeting.split(" ").length ? "\u00A0" : ""}</span>
          ))}
        </h1>
        <p className="mt-2 text-[15px] text-slate-500">{new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })} · Nothing important should slip through the cracks.</p>
        <div className="mt-4"><CycleStrip /></div>
        {hasDemo && <p className="mt-3 inline-flex rounded-full bg-[var(--navy)] px-3 py-1 text-xs font-bold text-[var(--teal)]">Showing demonstration data — clear it in Settings</p>}
      </div>

      <section aria-label="Daily briefing" className="ambient overflow-hidden rounded-3xl p-6 text-white shadow-lg">
        <div className="flex items-center gap-2 text-[var(--teal)]"><Sparkles size={17} /><h2 className="text-sm font-extrabold uppercase tracking-widest">Daily briefing</h2>
          <Badge tone="teal">Generated from your data</Badge></div>
        <p className="mt-3 text-lg leading-relaxed font-medium [overflow-wrap:anywhere]">{briefingParts.join(" ")}</p>
        {settings.focusArea && <p className="mt-2 text-sm text-slate-300">Your focus area: <strong className="text-[var(--teal)]">{settings.focusArea}</strong> — change it any time in Settings → Profile &amp; account.</p>}
        {focusFirst && <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-white/5 px-4 py-3">
          <span className="min-w-0 flex-1 text-sm"><span className="font-extrabold uppercase tracking-widest text-[var(--teal)] text-[11px]">Focus first&nbsp;</span>
            <span className="font-bold [overflow-wrap:anywhere]">{focusFirst.title}</span> <span className="text-slate-300">· {dueLabel(focusFirst)}</span></span>
          <button onClick={() => toggleDone(focusFirst)} className={btn + " bg-[var(--emerald)] text-white"}><Check size={15} /> {focusFirst.kind === "finance" ? "Mark paid" : "Mark done"}</button>
          <button onClick={() => openEdit(focusFirst)} className={btn + " bg-white/10 text-white border border-white/20"}>Open</button>
        </div>}
        <div className="mt-5 flex flex-wrap gap-2">
          <button onClick={() => go("assistant")} className={btn + " bg-[var(--emerald)] text-white"}><Sparkles size={15} /> Ask PHRONA</button>
          <button onClick={() => openNew()} className={btn + " bg-white/10 text-white border border-white/20"}><Plus size={15} /> Quick Add</button>
          <button onClick={() => go("insights")} className={btn + " bg-white/10 text-white border border-white/20"}><CalendarDays size={15} /> Weekly review</button>
          <button onClick={() => go("responsibilities")} className={btn + " bg-white/10 text-white border border-white/20"}>All responsibilities <ChevronRight size={15} /></button>
        </div>
        <div className="mt-6 grid grid-cols-3 gap-3 text-center">
          {[["Anticipate", `${upcoming.length} this week`], ["Protect", `${docsSoon.length} document${docsSoon.length === 1 ? "" : "s"} to watch`], ["Accomplish", `${completed.length} completed`]].map(([a, b]) => (
            <div key={a} className="rounded-2xl bg-white/5 px-2 py-3">
              <p className="text-[11px] font-extrabold uppercase tracking-widest text-[var(--teal)]">{a}</p>
              <p className="mt-1 text-sm font-bold">{b}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-label="Anticipation and protection alerts">
        <SectionTitle action={<button onClick={() => go("notifications")} className="text-sm font-bold text-[var(--emerald)]">All notifications</button>}>
          <span className="inline-flex items-center gap-2"><ShieldAlert size={17} className="text-[var(--emerald)]" /> Anticipation &amp; protection</span>
        </SectionTitle>
        {topAlerts.length ? <div className="grid gap-3 md:grid-cols-2">
          {topAlerts.map((a, i) => (
            <article key={a.key} className={`alert-in rounded-3xl border bg-white p-5 shadow-sm ${a.risk === "Confirmed risk" ? "border-red-200" : "border-amber-200"} ${i === 0 ? "md:col-span-2" : ""}`} style={{ animationDelay: `${i * 90}ms` }}>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={a.risk === "Confirmed risk" ? "red" : "amber"}>{a.risk}</Badge>
                {a.item?.demo && <Badge tone="navy">Demo</Badge>}
                <span className="text-xs font-bold text-[var(--grey)]">{a.when}</span>
              </div>
              <h3 className="mt-2 font-extrabold [overflow-wrap:anywhere]">{a.what}</h3>
              <p className="mt-1 text-sm leading-relaxed text-slate-500"><strong className="text-slate-700">Why it matters:</strong> {a.why}</p>
              <div className="mt-3.5 flex flex-wrap gap-2">
                <button onClick={() => (a.next.startsWith("Mark") && a.item) ? toggleDone(a.item) : go(a.view)} className={btnPrimary}>{a.next}</button>
                {a.item && !a.next.startsWith("Open") && <button onClick={() => go(a.view)} className={btnGhost}>Open</button>}
              </div>
            </article>
          ))}
        </div> : <Empty text="No confirmed or potential risks in your records right now." />}
        {alerts.length > topAlerts.length && <p className="mt-2.5 text-[13px] text-[var(--grey)]">Showing the top {topAlerts.length} of {alerts.length} — PHRONA caps alerts so the important ones stay visible.</p>}
      </section>

      <div className="grid gap-6 md:grid-cols-5">
        <section className="md:col-span-3" aria-label="Today's priorities">
          <SectionTitle action={<button onClick={() => go("responsibilities")} className="text-sm font-bold text-[var(--emerald)]">View all</button>}>Today's priorities</SectionTitle>
          {priorities.length ? <div className="stagger space-y-2.5">{priorities.map((it: Item) => <ItemRow key={it.id} it={it} toggleDone={toggleDone} openEdit={openEdit} />)}</div>
            : <Empty text="Nothing pressing today. Enjoy the calm." action={<button onClick={() => openNew()} className={btnPrimary}><Plus size={15} /> Add a responsibility</button>} />}
        </section>
        <div className="md:col-span-2 space-y-6">
          <section aria-label="Progress" className="rounded-3xl border border-[var(--line)] bg-white p-5 shadow-sm">
            <SectionTitle>Progress</SectionTitle>
            <div className="flex items-center gap-4">
              <svg width="76" height="76" viewBox="0 0 76 76" role="img" aria-label={`${pct}% resolved`} className="-rotate-90 shrink-0">
                <circle cx="38" cy="38" r="32" fill="none" stroke="#E8EEF5" strokeWidth="8" />
                <circle cx="38" cy="38" r="32" fill="none" stroke="var(--emerald)" strokeWidth="8" strokeLinecap="round" className="ring-anim"
                  strokeDasharray={2 * Math.PI * 32} strokeDashoffset={2 * Math.PI * 32 * (1 - (mounted ? pct : 0) / 100)} />
              </svg>
              <div className="flex items-end gap-2"><span className="text-4xl font-extrabold"><AnimatedNumber value={pct} />%</span><span className="pb-1 text-sm text-[var(--grey)]">resolved</span></div>
            </div>
            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Share of items completed">
              <div className="bar-fill h-full w-full origin-left rounded-full bg-[var(--emerald)]" style={{ transform: `scaleX(${mounted ? pct / 100 : 0})` }} /></div>
            <p className="mt-2.5 text-sm text-slate-500">{completed.length} completed · {open.length} open · {overdue.length} overdue</p>
          </section>
          <section aria-label="Week ahead" className="rounded-3xl border border-[var(--line)] bg-white p-5 shadow-sm">
            <SectionTitle>Week ahead</SectionTitle>
            <div className="stagger grid grid-cols-7 gap-1.5 text-center">
              {week.map((d, i) => (
                <div key={d.date} className={`rounded-xl py-2.5 ${i === 0 ? "bg-[var(--navy)] text-white" : "bg-slate-50"}`}>
                  <p className={`text-[11px] font-bold ${i === 0 ? "text-[var(--teal)]" : "text-[var(--grey)]"}`}>{d.label}</p>
                  <p className="font-extrabold">{d.day}</p>
                  <p className={`text-[11px] font-bold ${d.count ? "text-[var(--emerald)]" : "text-slate-300"}`}>{d.count || "·"}</p>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-[var(--grey)]">Numbers show items due each day.</p>
          </section>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <section aria-label="Upcoming deadlines">
          <SectionTitle action={<button onClick={() => go("finance")} className="text-sm font-bold text-[var(--emerald)]">Finances</button>}>Upcoming deadlines</SectionTitle>
          {upcoming.length ? <div className="stagger space-y-2.5">{upcoming.slice(0, 4).map((it: Item) => <ItemRow key={it.id} it={it} toggleDone={toggleDone} openEdit={openEdit} />)}</div>
            : <Empty text="No deadlines in the next 7 days." />}
        </section>
        <section aria-label="Pending commitments">
          <SectionTitle action={<button onClick={() => go("commitments")} className="text-sm font-bold text-[var(--emerald)]">View all</button>}>Pending commitments</SectionTitle>
          {commitments.length ? <div className="stagger space-y-2.5">{commitments.slice(0, 4).map((it: Item) => <ItemRow key={it.id} it={it} toggleDone={toggleDone} openEdit={openEdit} />)}</div>
            : <Empty text="No open promises. Your word is clear." />}
        </section>
      </div>

      {completed.length > 0 && (
        <section aria-label="Recently completed">
          <SectionTitle>Recently completed</SectionTitle>
          <div className="stagger space-y-2.5">{completed.slice(0, 3).map((it: Item) => <ItemRow key={it.id} it={it} toggleDone={toggleDone} />)}</div>
        </section>
      )}
    </div>
  );
}

/* ---------------- responsibilities ---------------- */
function Responsibilities({ items, categories = CATEGORIES, contexts, settings, persistSettings, saveContext, deleteContext, resetPersonalisation, openNew, openEdit, toggleDone, snooze, askDelete }: any) {
  const [filter, setFilter] = useState("All");
  const [cat, setCat] = useState("All categories");
  const [q, setQ] = useState("");
  const [newCat, setNewCat] = useState("");
  const [catMsg, setCatMsg] = useState("");
  const filters = ["All", "Upcoming", "Pending", "Overdue", "Completed"];
  const shown = items.filter((it: Item) => {
    if (cat !== "All categories" && it.category !== cat) return false;
    if (q && !(it.title + " " + (it.person || "") + " " + (it.description || "")).toLowerCase().includes(q.toLowerCase())) return false;
    const d = diffDays(it.dueDate);
    if (filter === "Completed") return it.status === "completed";
    if (filter === "Overdue") return isOverdue(it);
    if (filter === "Pending") return it.status !== "completed";
    if (filter === "Upcoming") return it.status !== "completed" && d !== null && d >= 0 && d <= 14;
    return true;
  }).sort((a: Item, b: Item) => (a.status === "completed" ? 1 : 0) - (b.status === "completed" ? 1 : 0) || (a.dueDate || "9999").localeCompare(b.dueDate || "9999"));
  return (
    <div className="rise">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-3xl font-extrabold tracking-tight">My Life</h1>
          <p className="mt-1 text-sm text-slate-500">Your responsibilities organised by life area — Personal, Work, Family, Finance, Education, Health, Documents and your own categories.</p></div>
        <button onClick={() => openNew("responsibility")} className={btnPrimary}><Plus size={16} /> New responsibility</button>
      </div>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <label className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} maxLength={100} onChange={e => setQ(e.target.value)} placeholder="Search title, person, notes…" aria-label="Search responsibilities" className={inputCls + " pl-9"} />
        </label>
        <select value={cat} onChange={e => setCat(e.target.value)} aria-label="Filter by category" className={inputCls + " sm:w-52"}>
          <option>All categories</option>{categories.map((c: string) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Life areas">
        {categories.map((c: string) => { const n = items.filter((i: Item) => i.category === c && i.status !== "completed").length; const Icon = CAT_ICON[c] || ListChecks; return (
          <button key={c} onClick={() => setCat(cat === c ? "All categories" : c)} aria-pressed={cat === c}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-bold ${cat === c ? "bg-[var(--emerald)] text-white" : "bg-white border border-[var(--line)] text-slate-600"}`}>
            <Icon size={13} />{c}{n ? <span className={cat === c ? "text-teal-100" : "text-[var(--grey)]"}>{n}</span> : null}
          </button>); })}
      </div>
      <form className="mt-3 flex max-w-md gap-2" onSubmit={e => { e.preventDefault();
          const name = cleanText(newCat, 40);
          if (!name) { setCatMsg("Type a category name first."); return; }
          if (categories.some((c: string) => c.toLowerCase() === name.toLowerCase())) { setCatMsg("That category already exists."); return; }
          persistSettings({ ...settings, customCategories: [...(settings.customCategories || []), name] });
          setNewCat(""); setCat(name); setCatMsg(`Added “${name}” — it now appears when you add a responsibility.`);
        }}>
        <label className="sr-only" htmlFor="new-cat">New custom category</label>
        <input id="new-cat" maxLength={40} className={inputCls + " flex-1 !py-2"} placeholder="Add your own category, e.g. Church, Side business…" value={newCat} onChange={e => setNewCat(e.target.value)} />
        <button type="submit" className={btnGhost}><Plus size={14} /> Category</button>
      </form>
      {catMsg && <p role="status" className="mt-2 text-[13px] font-semibold text-[var(--emerald)]">{catMsg}</p>}
      <div className="mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Status filter">
        {filters.map(f => <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
          className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition-all duration-200 ${filter === f ? "bg-[var(--navy)] text-white" : "bg-white border border-[var(--line)] text-slate-600"}`}>{f}</button>)}
      </div>
      <div className="stagger mt-5 space-y-2.5">
        {shown.length ? shown.map((it: Item) => <ItemRow key={it.id} it={it} toggleDone={toggleDone} openEdit={openEdit} askDelete={askDelete} snooze={snooze} />)
          : <Empty text={items.length ? "Nothing matches this search or filter." : "No responsibilities yet — add your first one and PHRONA will keep it in view."}
              action={<span className="flex flex-wrap justify-center gap-2">
                {items.length > 0 && <button onClick={() => { setQ(""); setCat("All categories"); setFilter("All"); }} className={btnGhost}><RotateCcw size={15} /> Clear search &amp; filters</button>}
                <button onClick={() => openNew("responsibility")} className={btnPrimary}><Plus size={15} /> Add one</button></span>} />}
      </div>
      <div className="mt-8">
        <Collapsible title="What PHRONA remembers — personal context" defaultOpen={false}>
          <ContextPanel contexts={contexts} settings={settings} persistSettings={persistSettings} saveContext={saveContext} deleteContext={deleteContext} resetPersonalisation={resetPersonalisation} />
        </Collapsible>
      </div>
    </div>
  );
}

/* ---------------- assistant (demonstration parser) ---------------- */
function parseMessage(raw: string): { draft: Item; notes: string[] } {
  const text = raw.trim(); const low = text.toLowerCase(); const notes: string[] = [];
  let due: string | undefined;
  const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const inDays = low.match(/in (\d+) days?/);
  const inWeeks = low.match(/in (\d+) weeks?/);
  const inMonths = low.match(/in (\d+) months?/);
  const isoMatch = low.match(/\d{4}-\d{2}-\d{2}/);
  if (isoMatch) due = isoMatch[0];
  else if (inMonths) { const d = new Date(); d.setMonth(d.getMonth() + parseInt(inMonths[1])); due = iso(d); }
  else if (/next month/.test(low)) { const d = new Date(); d.setMonth(d.getMonth() + 1); due = iso(d); }
  else if (inWeeks) due = addDays(parseInt(inWeeks[1]) * 7);
  else if (/\btomorrow\b/.test(low)) due = addDays(1);
  else if (/\btoday\b/.test(low)) due = todayISO();
  else if (inDays) due = addDays(parseInt(inDays[1]));
  else if (/next week/.test(low)) due = addDays(7);
  else {
    for (let i = 0; i < 7; i++) {
      if (low.includes(weekdays[i])) {
        const now = new Date(); let delta = (i - now.getDay() + 7) % 7;
        if (delta === 0 || low.includes("next " + weekdays[i])) delta += delta === 0 ? 7 : 0;
        if (low.includes("next " + weekdays[i]) && delta < 7 && (i - now.getDay() + 7) % 7 !== 0) delta = delta; // upcoming occurrence
        due = addDays(delta); break;
      }
    }
  }
  if (due) notes.push(`Date understood as ${fmtDate(due)}.`); else notes.push("No date found — please add one below so nothing is invented.");
  const amt = text.match(/[$€£₦]\s?(\d[\d,]*(?:\.\d{1,2})?)/) || low.match(/(\d[\d,]*(?:\.\d{1,2})?)\s*(dollars|euros|pounds|naira|cedis|shillings|rand)/);
  if (amt) amt[1] = amt[1].replace(/,/g, "");
  const amount = amt ? parseFloat(amt[1]) : undefined;
  if (amount) notes.push(`Amount detected: ${amount}.`);
  let kind: Kind = "responsibility";
  if (/\b(promised|promise|committed)\b/.test(low)) kind = "commitment";
  else if (/\b(bill|subscription|payment|pay|rent|invoice|trial|fees)\b/.test(low)) kind = "finance";
  else if (/\b(passport|licence|license|insurance|warranty|contract|visa|id card)\b/.test(low) && /\b(renew|expire|expiry|expires)\b/.test(low)) kind = "document";
  notes.push(`Type: ${kind === "finance" ? "Financial obligation" : kind === "commitment" ? "Commitment" : kind === "document" ? "Document" : "Responsibility"}.`);
  let category = "Personal";
  if (/\b(bill|pay|rent|bank|tax|invoice|money)\b/.test(low)) category = "Financial";
  else if (/\b(report|meeting|colleague|work|boss|client|project)\b/.test(low)) category = "Work";
  else if (/\b(passport|licence|license|document|insurance)\b/.test(low)) category = "Documents";
  else if (/\b(doctor|dentist|appointment|health|clinic)\b/.test(low)) category = "Health";
  else if (/\b(mum|dad|family|sister|brother|kids?|grandma)\b/.test(low)) category = "Family";
  else if (/\b(course|exam|study|school|class|fees)\b/.test(low)) category = "Education";
  let person = "";
  const toMatch = text.match(/\bto ([A-Z][a-z]+)\b/);
  const roleMatch = low.match(/\b(colleague|manager|boss|friend|mum|dad|sister|brother|landlord|client)\b/);
  if (toMatch) person = toMatch[1]; else if (roleMatch) person = roleMatch[1][0].toUpperCase() + roleMatch[1].slice(1);
  if (person) notes.push(`Related person: ${person}.`);
  const priority = /\b(urgent|asap|important|critical)\b/.test(low) ? "High" : "Medium";
  let title = text.replace(/^(remind me to|i have an?|i have|i need to|i also need to|i promised( my)?( \w+)?( i would)?|please)\s+/i, "")
    .replace(/\b(is\s+)?(due|by|on|before)?\s*(tomorrow|today|next month|next \w+|in \d+ (days?|weeks?|months?)|next week)\b.*$/i, "")
    .replace(/[$€£₦]\s?\d[\d,]*(\.\d+)?/g, "").trim().replace(/[.\s]+$/, "");
  if (!title) title = text;
  title = title[0].toUpperCase() + title.slice(1);
  return {
    notes,
    draft: { id: "", kind, title, category, dueDate: due || "", priority, status: "pending", person, amount, currency: "$", recurring: "None", reminder: "1 day before", madeDate: todayISO(), warningDays: 30, subtype: kind === "finance" ? "Bill" : kind === "document" ? "Passport" : "", snoozeCount: 0 },
  };
}
/* Split one message into several responsibilities, e.g.
   "My rent is due in three months. School fees are due next month.
    I also need to renew my passport." (words for numbers handled too) */
function parseMultiple(raw: string): { draft: Item; notes: string[]; missing: string[] }[] {
  const words: Record<string, string> = { one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", twelve: "12" };
  const normalised = raw.replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|twelve)\s+(days?|weeks?|months?)\b/gi, (_m, w, u) => `${words[w.toLowerCase()]} ${u}`);
  const segments = normalised.split(/[.;\n]+|\s+and also\s+|\s+also,\s+/i).map(s => s.trim()).filter(s => s.length > 3);
  const parts = segments.length > 1 ? segments : [normalised];
  return parts.slice(0, 6).map(seg => {
    const p = parseMessage(seg);
    const missing: string[] = [];
    if (!p.draft.dueDate) missing.push("due date");
    if (p.draft.kind === "finance" && !p.draft.amount) missing.push("amount");
    return { ...p, missing };
  });
}
function breakGoalSteps(title: string): string[] {
  const low = title.toLowerCase();
  if (/passport|licence|license|visa|document/.test(low)) return ["Check expiry date and official requirements", "Gather documents and photos", "Complete the application form", "Submit and pay any official fee", "Track progress and collect"];
  if (/save|money|buffer|fees|rent|debt/.test(low)) return ["Work out the exact amount needed", "Check what you can set aside each week", "Open a separate place to keep it", "Set a weekly reminder to move the amount", "Review halfway and adjust if needed"];
  if (/exam|course|study|learn|school/.test(low)) return ["List the topics or modules", "Block short study sessions in your week", "Do one practice check", "Review weak areas", "Final revision before the date"];
  return ["Define what done looks like", "Gather what you need", "Do the smallest first step", "Review progress halfway", "Finish and follow up"];
}
/* Continuity answers from the user's actual records — never invented. */
function answerFromData(raw: string, items: Item[], goals: Goal[]): string | null {
  const low = raw.toLowerCase();
  const openItems = items.filter(i => i.status !== "completed");
  const line = (it: Item) => `“${it.title}” (${it.kind === "document" ? "expires" : "due"} ${it.dueDate ? fmtDate(it.dueDate) : "no date set"}${it.person ? `, ${it.person}` : ""}${it.status === "completed" ? ", completed" : ""})`;
  if (/what am i forgetting|forgetting|overdue|slipped/.test(low)) {
    const od = openItems.filter(isOverdue);
    const soon = openItems.filter(i => { const d = diffDays(i.dueDate); return d !== null && d >= 0 && d <= 3; });
    if (!od.length && !soon.length) return "From your records, nothing is overdue and nothing lands in the next 3 days. If something isn't recorded here, I can't see it — tell me and I'll organise it.";
    return [od.length ? `Overdue in your records: ${od.map(line).join("; ")}.` : "", soon.length ? `Landing within 3 days: ${soon.map(line).join("; ")}.` : ""].filter(Boolean).join(" ");
  }
  if (/prioriti|most important|focus today|start with/.test(low)) {
    const ranked = [...openItems].filter(i => i.kind !== "document").sort((a, b) =>
      ((diffDays(a.dueDate) ?? 999) - (diffDays(b.dueDate) ?? 999)) || ((a.priority === "High" ? 0 : 1) - (b.priority === "High" ? 0 : 1)));
    if (!ranked.length) return "Your records show nothing open to prioritise. A calm day — or a good moment to capture what's on your mind.";
    return `Based only on your recorded dates and priorities, start with ${line(ranked[0])}${ranked[1] ? `, then ${line(ranked[1])}` : ""}${ranked[2] ? `, then ${line(ranked[2])}` : ""}.`;
  }
  if (/organise (this|my) week|organize (this|my) week|this week/.test(low)) {
    const wk = openItems.filter(i => { const d = diffDays(i.dueDate); return d !== null && d >= -99 && d <= 7; }).sort((a, b) => (a.dueDate || "").localeCompare(b.dueDate || ""));
    const od = wk.filter(isOverdue); const rest = wk.filter(i => !isOverdue(i));
    if (!wk.length) return "Your records show a clear week ahead — nothing overdue and nothing due in 7 days.";
    return `${od.length ? `First, ${od.length} overdue: ${od.map(line).join("; ")}. ` : ""}${rest.length ? `Then this week: ${rest.map(line).join("; ")}. ` : ""}One practical order: clear the overdue item, prepare anything due in 2 days, and move one thing if a single day looks crowded.`;
  }
  if (/what is happening with|what's happening with|status of|where (is|are) .* (with|on)|progress on/.test(low)) {
    const stop = new Set(["what", "happening", "with", "status", "progress", "the", "my", "is", "are", "where", "renewal"]);
    const keys = low.replace(/[^a-z\s]/g, " ").split(/\s+/).filter(w => w.length > 3 && !stop.has(w));
    const foundItems = items.filter(i => keys.some(k => (i.title + " " + (i.description || "")).toLowerCase().includes(k)));
    const foundGoals = goals.filter(g => keys.some(k => g.title.toLowerCase().includes(k)));
    if (!foundItems.length && !foundGoals.length) return `I searched your records for ${keys.join(", ") || "that"} and found nothing recorded. I won't guess — add it and I'll track it from there.`;
    const parts: string[] = [];
    for (const g of foundGoals) { const next = g.milestones.find(m => !m.done); parts.push(`Goal “${g.title}” is ${goalProgress(g)}% through its milestones${g.targetDate ? `, target ${fmtDate(g.targetDate)}` : ""}. Next step: ${g.nextAction || next?.label || "not set"}.`); }
    for (const it of foundItems) parts.push(`${line(it)}${(it.snoozeCount || 0) ? `, postponed ${it.snoozeCount}×` : ""}.`);
    return parts.join(" ");
  }
  return null;
}
function Assistant({ createItem, go, items = [], goals = [], saveGoal, settings, contexts = [], submitFeedback }: any) {
  const [messages, setMessages] = useState<{ from: "user" | "phrona"; text: string }[]>([
    { from: "phrona", text: "Hello. Describe one responsibility — or several at once — and I'll organise them into records you confirm first. You can also ask what you're forgetting, what to prioritise, or what's happening with something. I answer from your records and never invent dates." },
  ]);
  const [input, setInput] = useState("");
  const [previews, setPreviews] = useState<{ draft: Item; notes: string[]; missing: string[] }[]>([]);
  const [goalPreview, setGoalPreview] = useState<Goal | null>(null);
  const [draftMsg, setDraftMsg] = useState("");
  const [copied, setCopied] = useState(false);
  const [flagged, setFlagged] = useState<Set<number>>(new Set());
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [typing, setTyping] = useState(false);
  const currencySymbol = CURRENCIES[settings?.currencyCode || "NGN"] || "₦";
  const voiceAvailable = typeof window !== "undefined" && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  const chips = ["My rent is due in three months. My daughter's school fees are due next month. I also need to renew my passport.", "What am I forgetting?", "What should I prioritise today?", "Help me organise this week", "What is happening with my passport renewal?", "Break renewing my passport into steps", "Draft a follow-up message to my manager", "I promised my colleague I would send the report tomorrow"];
  const send = (text: string) => {
    const t = cleanText(text, 600); if (!t || typing) return;
    setMessages(m => [...m, { from: "user", text: t }]);
    setInput(""); setTyping(true); setCopied(false);
    setTimeout(() => {
      setTyping(false);
      const low = t.toLowerCase();
      /* draft a follow-up — template only, user copies and sends themselves */
      if (/draft|write (a|me)|follow[- ]?up message|message to/.test(low) && !/remind/.test(low)) {
        const person = (t.match(/\bto (?:my )?([A-Za-z]+)/i)?.[1] || "there");
        const openCommit = items.find((i: Item) => i.kind === "commitment" && i.status !== "completed");
        setDraftMsg(`Hi ${person === "there" ? "there" : person},\n\nJust following up${openCommit ? ` on “${openCommit.title}”` : ""}. I wanted to check where things stand and agree the next step.\n\nWould ${"tomorrow"} work for a quick update? Happy to adjust to what suits you.\n\nThanks,\n${settings?.name?.split(" ")[0] || "[your name]"}`);
        setMessages(m => [...m, { from: "phrona", text: "Here's a draft you can edit and copy. I never send messages for you — sending stays entirely in your hands." }]);
        return;
      }
      /* break a goal into steps */
      if (/break .* into steps|steps for|plan for/.test(low)) {
        const title = cleanText(t.replace(/.*?(break|steps for|plan for)\s+/i, "").replace(/\s+into steps.*$/i, ""), 100) || "Your goal";
        const steps = breakGoalSteps(title);
        setGoalPreview({ id: "", title: title[0].toUpperCase() + title.slice(1), targetDate: addDays(30), nextAction: steps[0], milestones: steps.map((label, i) => ({ id: "m" + i, label, done: false })) });
        setMessages(m => [...m, { from: "phrona", text: "Here's that goal broken into manageable steps. Adjust the title or target, then confirm to save it in Plans & Goals — nothing is saved yet." }]);
        return;
      }
      /* continuity questions answered from real records */
      const answer = answerFromData(t, items, goals);
      if (answer) { setMessages(m => [...m, { from: "phrona", text: answer }]); return; }
      /* otherwise: capture one or many responsibilities */
      const parsed = parseMultiple(t).map(p => ({ ...p, draft: { ...p.draft, currency: currencySymbol } }));
      setPreviews(parsed);
      const firstMissing = parsed.find(p => p.missing.length);
      setMessages(m => [...m, { from: "phrona", text: parsed.length > 1
        ? `I found ${parsed.length} separate responsibilities in that. Each has its own card below — confirm them all, or one by one.${firstMissing ? ` One question: what's the ${firstMissing.missing[0]} for “${firstMissing.draft.title}”? You can add it on its card — I won't invent it.` : ""}`
        : `Here's what I understood.${firstMissing ? ` One question: what's the ${firstMissing.missing[0]} for “${firstMissing.draft.title}”? Add it on the card — I won't invent it.` : " Check it, adjust anything, then confirm."} Nothing is saved until you confirm.` }]);
    }, settings?.lowBandwidth ? 60 : 750);
  };
  const confirmOne = async (idx: number): Promise<boolean> => {
    const p = previews[idx]; if (!p) return false;
    const { item, error } = sanitizeItem(p.draft);
    if (error) { setMessages(m => [...m, { from: "phrona", text: `I can't save “${p.draft.title}” yet: ${error}` }]); return false; }
    const saved = await createItem(item);
    setMessages(m => [...m, { from: "phrona", text: `Created: “${saved.title}”${saved.dueDate ? ` due ${fmtDate(saved.dueDate)}` : ""} — find it in ${saved.kind === "finance" ? "Finance" : saved.kind === "commitment" ? "Commitments" : saved.kind === "document" ? "Documents" : "My Life"}.` }]);
    setPreviews(prev => prev.filter((_, i) => i !== idx));
    return true;
  };
  const confirmAll = async () => {
    setBusy(true);
    let savedCount = 0;
    for (const p of [...previews]) {
      const { item, error } = sanitizeItem(p.draft);
      if (error) { setMessages(m => [...m, { from: "phrona", text: `Skipped “${p.draft.title}”: ${error} Its card stays below so you can fix it.` }]); continue; }
      await createItem(item); savedCount++;
      setPreviews(prev => prev.filter(x => x !== p));
    }
    if (savedCount) setMessages(m => [...m, { from: "phrona", text: `Done — ${savedCount} record${savedCount > 1 ? "s" : ""} created and organised. Today will now anticipate them for you.` }]);
    setBusy(false);
  };
  const startVoice = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    try {
      const rec = new SR(); rec.lang = navigator.language || "en"; rec.interimResults = false;
      rec.onresult = (e: any) => { const said = e.results?.[0]?.[0]?.transcript || ""; if (said) setInput(prev => (prev ? prev + " " : "") + said); };
      rec.onend = () => setListening(false); rec.onerror = () => setListening(false);
      setListening(true); rec.start();
    } catch { setListening(false); }
  };
  return (
    <div className="rise mx-auto max-w-3xl">
      <h1 className="text-3xl font-extrabold tracking-tight">PHRONA AI</h1>
      <p className="mt-2 rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">
        <strong>Demonstration mode.</strong> This is a built-in language parser, not a live AI service. It can split several responsibilities from one message, answer continuity questions from your records, break goals into steps and draft follow-ups — and saves nothing without your confirmation. Your data is not used to train models.
        {settings?.memoryOn === false ? " Personal memory is currently off." : contexts.length ? ` Remembered context: ${contexts.length} entr${contexts.length === 1 ? "y" : "ies"} (manage in My Life).` : ""}
      </p>
      <div className="mt-5 space-y-3" aria-live="polite">
        {messages.map((m, i) => (
          <div key={i} className={`flex flex-col ${m.from === "user" ? "items-end" : "items-start"}`}>
            <div className={`msg-in max-w-[85%] rounded-3xl px-4 py-3 text-[15px] leading-relaxed [overflow-wrap:anywhere] ${m.from === "user" ? "bg-[var(--navy)] text-white rounded-br-lg" : "bg-white border border-[var(--line)] rounded-bl-lg shadow-sm"}`}>{m.text}</div>
            {m.from === "phrona" && (flagged.has(i)
              ? <p className="mt-1 flex min-h-[44px] items-center gap-1 text-xs font-semibold text-[var(--emerald)]" role="status"><Flag size={12} /> Flagged and saved as feedback — thanks. See it in Settings → Feedback.</p>
              : <button onClick={async () => { const ok = submitFeedback ? await submitFeedback("AI extraction", `Flagged PHRONA reply: ${m.text}`) : false; if (ok) setFlagged(prev => new Set(prev).add(i)); }} className="mt-1 flex items-center gap-1 px-2 text-xs font-semibold text-slate-500 hover:text-red-700">
                  <Flag size={12} /> Flag incorrect extraction</button>)}
          </div>
        ))}
      </div>
      {typing && (
        <div className="flex justify-start" aria-live="polite">
          <div className="flex items-center gap-1.5 rounded-3xl rounded-bl-lg border border-[var(--line)] bg-white px-4 py-3.5 shadow-sm" aria-label="PHRONA is typing">
            {[0, 1, 2].map(i => <span key={i} className="tdot h-2 w-2 rounded-full bg-[var(--emerald)]" style={{ animationDelay: `${i * 160}ms` }} />)}
          </div>
        </div>
      )}
      {previews.length > 0 && (
        <div className="mt-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-extrabold"><Sparkles size={17} className="text-[var(--emerald)]" /> {previews.length} preview{previews.length > 1 ? "s" : ""} — confirm before saving</h2>
            {previews.length > 1 && <button onClick={confirmAll} disabled={busy} className={btnPrimary}><Check size={15} /> Confirm all {previews.length}</button>}
          </div>
          {previews.map((preview, idx) => {
            const patch = (p: Partial<Item>) => setPreviews(prev => prev.map((x, i) => i === idx ? { ...x, draft: { ...x.draft, ...p }, missing: x.missing.filter(mn => !(mn === "due date" && p.dueDate) && !(mn === "amount" && p.amount)) } : x));
            return (
            <section key={idx} aria-label={`Preview ${idx + 1}: ${preview.draft.title}`} className="preview-in rounded-3xl border-2 border-[var(--emerald)]/40 bg-white p-5 shadow-md" style={{ animationDelay: `${idx * 90}ms` }}>
              <div className="flex flex-wrap gap-1.5">
                <Badge tone="teal">{preview.draft.kind === "finance" ? "Finance" : preview.draft.kind}</Badge>
                {preview.missing.map(mn => <Badge key={mn} tone="amber"><AlertTriangle size={11} />Missing {mn} — please add</Badge>)}
              </div>
              <ul className="mt-2.5 space-y-1 text-sm text-slate-500">{preview.notes.map(n => <li key={n}>• {n}</li>)}</ul>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2"><label className={labelCls} htmlFor={`ai-title-${idx}`}>Title</label>
                  <input id={`ai-title-${idx}`} className={inputCls} value={preview.draft.title} onChange={e => patch({ title: e.target.value })} /></div>
                <div><label className={labelCls} htmlFor={`ai-kind-${idx}`}>Type</label>
                  <select id={`ai-kind-${idx}`} className={inputCls} value={preview.draft.kind} onChange={e => patch({ kind: e.target.value as Kind })}>
                    <option value="responsibility">Responsibility</option><option value="commitment">Commitment</option>
                    <option value="finance">Financial obligation</option><option value="document">Document</option></select></div>
                <div><label className={labelCls} htmlFor={`ai-date-${idx}`}>{preview.draft.kind === "document" ? "Expiry date" : "Due date"} {!preview.draft.dueDate && <span className="text-amber-600 normal-case">(please add)</span>}</label>
                  <input id={`ai-date-${idx}`} type="date" className={inputCls} value={preview.draft.dueDate || ""} onChange={e => patch({ dueDate: e.target.value })} /></div>
                <div><label className={labelCls} htmlFor={`ai-cat-${idx}`}>Category</label>
                  <select id={`ai-cat-${idx}`} className={inputCls} value={preview.draft.category} onChange={e => patch({ category: e.target.value })}>
                    {CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></div>
                <div><label className={labelCls} htmlFor={`ai-person-${idx}`}>Related person</label>
                  <input id={`ai-person-${idx}`} className={inputCls} value={preview.draft.person || ""} onChange={e => patch({ person: e.target.value })} /></div>
                {preview.draft.kind === "finance" && <div><label className={labelCls} htmlFor={`ai-amount-${idx}`}>Amount ({currencySymbol.trim()}) {!preview.draft.amount && <span className="text-amber-600 normal-case">(please add)</span>}</label>
                  <input id={`ai-amount-${idx}`} type="number" min="0" step="0.01" className={inputCls} value={preview.draft.amount ?? ""} onChange={e => patch({ amount: parseFloat(e.target.value) || 0 })} /></div>}
              </div>
              <div className="mt-5 flex flex-wrap gap-2">
                <button onClick={async () => { setBusy(true); await confirmOne(idx); setBusy(false); }} disabled={busy || !preview.draft.title.trim()} className={btnPrimary}><Check size={16} /> Confirm this one</button>
                <button onClick={() => { setPreviews(prev => prev.filter((_, i) => i !== idx)); setMessages(m => [...m, { from: "phrona", text: `Discarded “${preview.draft.title}” — nothing was saved for it.` }]); }} className={btnGhost}>Discard</button>
              </div>
            </section>); })}
        </div>
      )}
      {goalPreview && (
        <section aria-label="Goal steps preview" className="preview-in mt-5 rounded-3xl border-2 border-[var(--emerald)]/40 bg-white p-5 shadow-md">
          <h2 className="flex items-center gap-2 font-extrabold"><Target size={17} className="text-[var(--emerald)]" /> Goal preview — confirm before saving</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div><label className={labelCls} htmlFor="ai-goal-title">Goal</label>
              <input id="ai-goal-title" className={inputCls} value={goalPreview.title} onChange={e => setGoalPreview({ ...goalPreview, title: e.target.value })} /></div>
            <div><label className={labelCls} htmlFor="ai-goal-target">Target date</label>
              <input id="ai-goal-target" type="date" className={inputCls} value={goalPreview.targetDate || ""} onChange={e => setGoalPreview({ ...goalPreview, targetDate: e.target.value })} /></div>
          </div>
          <ol className="mt-4 space-y-2">
            {goalPreview.milestones.map((m, i) => <li key={m.id} className="flex items-center gap-2.5 text-sm">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-50 text-xs font-extrabold text-[var(--emerald)]">{i + 1}</span>
              <input aria-label={`Step ${i + 1}`} className={inputCls + " flex-1 !py-2"} value={m.label}
                onChange={e => setGoalPreview({ ...goalPreview, milestones: goalPreview.milestones.map(x => x.id === m.id ? { ...x, label: e.target.value } : x) })} />
            </li>)}
          </ol>
          <div className="mt-5 flex flex-wrap gap-2">
            <button disabled={busy || !goalPreview.title.trim()} onClick={async () => { setBusy(true); await saveGoal(goalPreview); setBusy(false); setGoalPreview(null);
              setMessages(m => [...m, { from: "phrona", text: "Goal saved in Plans & Goals with those milestones. Its next action is ready when you are." }]); }} className={btnPrimary}><Check size={16} /> Confirm &amp; save goal</button>
            <button onClick={() => { setGoalPreview(null); setMessages(m => [...m, { from: "phrona", text: "Discarded — no goal was saved." }]); }} className={btnGhost}>Discard</button>
            <button onClick={() => go("goals")} className={btnGhost}>Open Plans &amp; Goals</button>
          </div>
        </section>
      )}
      {draftMsg && (
        <section aria-label="Draft follow-up message" className="preview-in mt-5 rounded-3xl border border-[var(--line)] bg-white p-5 shadow-md">
          <h2 className="flex items-center gap-2 font-extrabold"><MessagesSquare size={17} className="text-[var(--emerald)]" /> Draft follow-up — yours to copy and send</h2>
          <label className="sr-only" htmlFor="ai-draft">Draft message</label>
          <textarea id="ai-draft" rows={8} maxLength={1000} className={inputCls + " mt-3 leading-relaxed"} value={draftMsg} onChange={e => { setDraftMsg(e.target.value); setCopied(false); }} />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button onClick={() => { const el = document.getElementById("ai-draft") as HTMLTextAreaElement | null; if (el) { el.focus(); el.select(); try { document.execCommand("copy"); setCopied(true); } catch { setCopied(false); } } }} className={btnPrimary}><Copy size={15} /> {copied ? "Copied" : "Copy draft"}</button>
            <button onClick={() => setDraftMsg("")} className={btnGhost}>Discard draft</button>
            <span className="text-xs text-[var(--grey)]">PHRONA never sends this for you.</span>
          </div>
        </section>
      )}
      <div className="mt-6 flex flex-wrap gap-1.5">
        {chips.map(c => <button key={c} onClick={() => send(c)} className="rounded-full border border-[var(--line)] bg-white px-3 py-1.5 text-[13px] font-medium text-slate-600 hover:border-[var(--emerald)] hover:text-[var(--emerald)]">{c}</button>)}
      </div>
      <form className="mt-4 flex gap-2" onSubmit={e => { e.preventDefault(); send(input); }}>
        <label className="sr-only" htmlFor="ai-input">Describe a responsibility or ask a question</label>
        <input id="ai-input" maxLength={600} value={input} onChange={e => setInput(e.target.value)} placeholder="e.g. Rent in 3 months, school fees next month, renew my passport…" className={inputCls + " flex-1 !py-3.5 rounded-2xl"} />
        <button type="button" onClick={startVoice} disabled={!voiceAvailable} aria-label={voiceAvailable ? "Voice input" : "Voice input not available in this browser"}
          title={voiceAvailable ? "Voice input (browser speech recognition)" : "Voice input isn't available in this browser — typing works as normal"}
          className={(listening ? btnPrimary : btnGhost) + " !px-3.5 rounded-2xl"}><Mic size={17} className={listening ? "animate-pulse" : ""} /></button>
        <button type="submit" disabled={!input.trim()} className={btnPrimary + " !px-5 rounded-2xl"}><Send size={16} /> Send</button>
      </form>
      <p className="mt-3 text-xs text-[var(--grey)]">{listening ? "Listening… speak now, then check the text before sending." : voiceAvailable ? "Voice input uses your browser's speech recognition where available; text always works too." : "Voice input isn't available in this browser — text input works fully."} PHRONA has no access to your messages or email.</p>
    </div>
  );
}

/* ---------------- commitments / finance / documents ---------------- */
function PageHead({ title, sub, action }: any) {
  return <div className="flex flex-wrap items-center justify-between gap-3">
    <div><h1 className="text-3xl font-extrabold tracking-tight">{title}</h1><p className="mt-1 text-sm text-slate-500 max-w-xl">{sub}</p></div>{action}</div>;
}
function Commitments({ items, openNew, openEdit, toggleDone, askDelete }: any) {
  const sorted = [...items].sort((a, b) => (a.status === "completed" ? 1 : 0) - (b.status === "completed" ? 1 : 0) || (a.dueDate || "").localeCompare(b.dueDate || ""));
  return <div className="rise">
    <PageHead title="Commitments" sub="Promises you've made, and to whom. PHRONA only knows what you record here — it cannot read your private messages."
      action={<button onClick={() => openNew("commitment")} className={btnPrimary}><Plus size={16} /> New commitment</button>} />
    <div className="stagger mt-6 space-y-2.5">
      {sorted.length ? sorted.map((it: Item) => <ItemRow key={it.id} it={it} toggleDone={toggleDone} openEdit={openEdit} askDelete={askDelete}
        extra={it.madeDate ? <Badge>Made {fmtDate(it.madeDate)}</Badge> : null} />)
        : <Empty text="No commitments recorded yet." action={<button onClick={() => openNew("commitment")} className={btnPrimary}><Plus size={15} /> Record a promise</button>} />}
    </div>
  </div>;
}
function Finance({ items, currencySymbol = "₦", openNew, openEdit, toggleDone, askDelete }: any) {
  const unpaid = items.filter((i: Item) => i.status !== "completed");
  const sum = (days: number) => unpaid.filter((i: Item) => { const d = diffDays(i.dueDate); return d !== null && d <= days; }).reduce((s: number, i: Item) => s + Number(i.amount || 0), 0);
  const sorted = [...items].sort((a, b) => (a.status === "completed" ? 1 : 0) - (b.status === "completed" ? 1 : 0) || (a.dueDate || "").localeCompare(b.dueDate || ""));
  return <div className="rise">
    <PageHead title="Finance" sub="Bills, subscriptions, school fees and trials — tracked so nothing is forgotten. PHRONA never makes payments or accesses bank accounts."
      action={<button onClick={() => openNew("finance")} className={btnPrimary}><Plus size={16} /> New obligation</button>} />
    <div className="stagger mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
      {[["Due in next 7 days", sum(7)], ["Due in next 30 days", sum(30)], ["Open obligations", unpaid.length]].map(([l, v], i) => (
        <div key={l as string} className={`lift rounded-3xl p-5 shadow-sm ${i === 0 ? "bg-[var(--navy)] text-white" : "border border-[var(--line)] bg-white"}`}>
          <p className={`text-xs font-extrabold uppercase tracking-widest ${i === 0 ? "text-[var(--teal)]" : "text-[var(--grey)]"}`}>{l}</p>
          <p className="mt-1.5 text-3xl font-extrabold">{i === 2 ? <AnimatedNumber value={Number(v)} /> : <AnimatedNumber value={Number(v)} decimals={2} prefix={currencySymbol} />}</p>
        </div>
      ))}
    </div>
    <div className="stagger mt-6 space-y-2.5">
      {sorted.length ? sorted.map((it: Item) => <ItemRow key={it.id} it={it} toggleDone={toggleDone} openEdit={openEdit} askDelete={askDelete}
        extra={it.status === "completed" ? <Badge tone="green">Paid</Badge> : (diffDays(it.dueDate) ?? 99) <= 3 ? <Badge tone="amber"><AlertTriangle size={11} />Approaching</Badge> : null} />)
        : <Empty text="No financial obligations recorded." action={<button onClick={() => openNew("finance")} className={btnPrimary}><Plus size={15} /> Add a bill</button>} />}
    </div>
  </div>;
}
function Documents({ items, openNew, openEdit, askDelete }: any) {
  const sorted = [...items].sort((a, b) => (a.dueDate || "").localeCompare(b.dueDate || ""));
  const status = (it: Item) => { const d = diffDays(it.dueDate); if (d === null) return ["No expiry set", "grey"]; if (d < 0) return ["Expired", "red"]; if (d <= (it.warningDays || 30)) return [`Expiring soon · ${d}d left`, "amber"]; return [`Valid · ${d}d left`, "green"]; };
  return <div className="rise">
    <PageHead title="Documents" sub="Passports, licences, insurance and warranties — with advance warning before they expire. Record dates only; never upload document numbers here."
      action={<button onClick={() => openNew("document")} className={btnPrimary}><Plus size={16} /> New document</button>} />
    <div className="stagger mt-6 grid gap-3 sm:grid-cols-2">
      {sorted.length ? sorted.map((it: Item) => { const [label, tone] = status(it); return (
        <div key={it.id} className="lift rounded-3xl border border-[var(--line)] bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-50 text-[var(--emerald)]"><Landmark size={20} /></span>
            <div className="flex gap-1">
              <button onClick={() => openEdit(it)} aria-label={`Edit ${it.title}`} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><Pencil size={16} /></button>
              <button onClick={() => askDelete(it)} aria-label={`Delete ${it.title}`} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={16} /></button>
            </div>
          </div>
          <p className="mt-3 text-lg font-extrabold [overflow-wrap:anywhere]">{it.title}</p>
          <p className="text-sm text-slate-500">{it.subtype} · expires {fmtDate(it.dueDate)}</p>
          {it.description && <p className="mt-1 text-sm text-slate-500 [overflow-wrap:anywhere]">{it.description}</p>}
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Badge tone={tone}>{label}</Badge><Badge>Warn {it.warningDays || 30}d ahead</Badge>{it.demo && <Badge tone="navy">Demo</Badge>}
          </div>
        </div>); })
        : <div className="sm:col-span-2"><Empty text="No documents tracked yet." action={<button onClick={() => openNew("document")} className={btnPrimary}><Plus size={15} /> Add a document</button>} /></div>}
    </div>
  </div>;
}

/* ---------------- notifications ---------------- */
function Notifications({ notifs, settings, persistSettings, go }: any) {
  const [level, setLevel] = useState("All");
  const levels = ["All", "Urgent", "Important", "Upcoming", "Informational", "Completed"];
  const tone: Record<string, string> = { Urgent: "red", Important: "amber", Upcoming: "teal", Informational: "grey", Completed: "green" };
  const shown = notifs.filter((n: any) => level === "All" || n.level === level);
  const markRead = (key: string) => { if (!settings.readKeys.includes(key)) persistSettings({ ...settings, readKeys: [...settings.readKeys, key] }); };
  return <div className="rise">
    <PageHead title="Notifications" sub="Generated from your own records, grouped by urgency — no noise."
      action={<button onClick={() => persistSettings({ ...settings, readKeys: notifs.map((n: any) => n.key) })} className={btnGhost}><Check size={15} /> Mark all read</button>} />
    <div className="mt-5 flex flex-wrap gap-1.5">
      {levels.map(l => <button key={l} onClick={() => setLevel(l)} aria-pressed={level === l}
        className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition-all duration-200 ${level === l ? "bg-[var(--navy)] text-white" : "bg-white border border-[var(--line)] text-slate-600"}`}>{l}</button>)}
    </div>
    <div className="stagger mt-5 space-y-2.5">
      {shown.length ? shown.map((n: any) => {
        const read = settings.readKeys.includes(n.key);
        return <div key={n.key} className={`flex items-start gap-3 rounded-2xl border border-[var(--line)] bg-white p-4 shadow-sm ${read ? "opacity-55" : ""}`}>
          <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${read ? "bg-slate-200" : "bg-[var(--emerald)]"}`} />
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2"><p className="font-semibold [overflow-wrap:anywhere]">{n.title}</p><Badge tone={tone[n.level]}>{n.level}</Badge>{n.item?.demo && <Badge tone="navy">Demo</Badge>}</div>
            <p className="mt-0.5 text-sm text-slate-500 [overflow-wrap:anywhere]">{n.body}</p>
          </div>
          <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row">
            {n.item && <button onClick={() => { markRead(n.key); go(n.item.kind === "finance" ? "finance" : n.item.kind === "commitment" ? "commitments" : n.item.kind === "document" ? "documents" : "responsibilities"); }}
              className="px-2 text-sm font-bold text-[var(--emerald)]" aria-label={`Open ${n.item.title}`}>Open</button>}
            {!read && <button onClick={() => markRead(n.key)} className="px-2 text-sm font-bold text-[var(--emerald)]">Mark read</button>}
          </span>
        </div>;
      }) : <Empty text={level === "All" ? "Nothing here. All quiet — new alerts appear from your own records." : `No ${level.toLowerCase()} notifications right now.`}
            action={<span className="flex flex-wrap justify-center gap-2">
              {level !== "All" && <button onClick={() => setLevel("All")} className={btnGhost}>Show all levels</button>}
              <button onClick={() => go("dashboard")} className={btnPrimary}>Back to Today</button></span>} />}
    </div>
    <p className="mt-5 text-sm text-slate-500">Choose which levels alert you in <button onClick={() => go("settings")} className="font-bold text-[var(--emerald)]">Settings</button>.</p>
  </div>;
}

/* ---------------- insights ---------------- */
function Insights({ items, open, overdue, completed, go, openNew, goals = [] }: any) {
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(i - 6);
    return { date, label: new Date(date + "T00:00:00").toLocaleDateString(undefined, { weekday: "narrow" }),
      count: completed.filter((it: Item) => it.completedAt === date).length };
  });
  const maxBar = Math.max(1, ...last7.map(d => d.count));
  const cats = CATEGORIES.map(c => ({ c, n: items.filter((i: Item) => i.kind === "responsibility" && i.category === c && i.status !== "completed").length })).filter(x => x.n > 0).sort((a, b) => b.n - a.n);
  const maxCat = Math.max(1, ...cats.map(x => x.n));
  const postponed = items.reduce((s: number, i: Item) => s + (i.snoozeCount || 0), 0);
  const upcomingCount = open.filter((i: Item) => { const d = diffDays(i.dueDate); return d !== null && d >= 0 && d <= 7; }).length;
  const stats: [string, number, string][] = [
    ["Completed", completed.length, "items resolved"], ["Overdue", overdue.length, "need attention"],
    ["Postponed", postponed, "times snoozed"], ["Due this week", upcomingCount, "upcoming obligations"],
  ];
  const doneThisWeek = completed.filter((i: Item) => (diffDays(i.completedAt) ?? -99) >= -6);
  const postponedItems = items.filter((i: Item) => i.status !== "completed" && (i.snoozeCount || 0) > 0).sort((a: Item, b: Item) => (b.snoozeCount || 0) - (a.snoozeCount || 0));
  const dayCounts: Record<string, Item[]> = {};
  for (const it of open) { const d = diffDays(it.dueDate); if (it.dueDate && d !== null && d >= 0 && d <= 14) (dayCounts[it.dueDate] = dayCounts[it.dueDate] || []).push(it); }
  const crowded = Object.entries(dayCounts).filter(([, l]) => l.length >= 3).sort((a, b) => a[0].localeCompare(b[0]));
  const suggestions: { text: string; label: string; run: () => void }[] = [];
  if (overdue.length) suggestions.push({ text: `Clear or reschedule “${overdue[0].title}” first — it's the oldest open loop.`, label: "Open My Life", run: () => go("responsibilities") });
  if (crowded.length) suggestions.push({ text: `${fmtDate(crowded[0][0])} has ${crowded[0][1].length} items due. Moving one earlier makes that day realistic.`, label: "Review the plan", run: () => go("responsibilities") });
  if (postponedItems.length) suggestions.push({ text: `“${postponedItems[0].title}” has been postponed ${postponedItems[0].snoozeCount}×. Break it into a smaller first step, or give it a kinder date.`, label: "Ask PHRONA AI", run: () => go("assistant") });
  if (goals.length) { const g = goals[0]; suggestions.push({ text: `Goal “${g.title}” is ${goalProgress(g)}% there. Next action: ${g.nextAction || g.milestones.find((m: Milestone) => !m.done)?.label || "set one in Plans & Goals"}.`, label: "Open Plans & Goals", run: () => go("goals") }); }
  if (!suggestions.length) suggestions.push({ text: "Your plan looks realistic right now. Capture anything new before it becomes urgent.", label: "Quick Add", run: () => openNew() });
  return <div className="rise">
    <PageHead title="Insights" sub="Factual patterns from your records — no invented productivity scores, no streaks, no guilt." />
    <section aria-label="Weekly review" className="ambient mt-6 overflow-hidden rounded-3xl p-6 text-white shadow-lg">
      <div className="flex items-center gap-2 text-[var(--teal)]"><CalendarDays size={17} /><h2 className="text-sm font-extrabold uppercase tracking-widest">Weekly review</h2></div>
      <p className="mt-3 text-lg font-medium leading-relaxed">
        {doneThisWeek.length ? `You completed ${doneThisWeek.length} thing${doneThisWeek.length > 1 ? "s" : ""} this week` : "Nothing completed this week yet — that's information, not a verdict"}
        {overdue.length ? `, with ${overdue.length} overdue still open` : ", with nothing overdue"}
        {upcomingCount ? ` and ${upcomingCount} due in the next 7 days.` : " and a clear week ahead."}
        {crowded.length ? ` Watch ${fmtDate(crowded[0][0])}: ${crowded[0][1].length} items land together.` : " No single day looks overloaded."}
      </p>
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {([
          ["Completed this week", doneThisWeek.slice(0, 4).map((i: Item) => i.title), "Nothing completed yet — one small finish counts."],
          ["Still open", [...overdue, ...open.filter((i: Item) => !overdue.includes(i))].slice(0, 4).map((i: Item) => `${i.title} · ${dueLabel(i)}`), "Nothing open. A clear board."],
          ["Coming up (7 days)", open.filter((i: Item) => { const d = diffDays(i.dueDate); return d !== null && d >= 0 && d <= 7; }).sort((a: Item, b: Item) => (a.dueDate || "").localeCompare(b.dueDate || "")).slice(0, 4).map((i: Item) => `${i.title} · ${dueLabel(i)}`), "Nothing due in the next 7 days."],
        ] as [string, string[], string][]).map(([h, list, empty]) => (
          <div key={h} className="rounded-2xl bg-white/5 px-4 py-3.5">
            <h3 className="text-[11px] font-extrabold uppercase tracking-widest text-[var(--teal)]">{h}</h3>
            {list.length ? <ul className="mt-2 space-y-1.5 text-sm">{list.map(t => <li key={t} className="[overflow-wrap:anywhere]">• {t}</li>)}</ul>
              : <p className="mt-2 text-sm text-slate-300">{empty}</p>}
          </div>
        ))}
      </div>
      <div className="mt-5 space-y-2">
        {suggestions.slice(0, 3).map(s => (
          <div key={s.text} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/5 px-4 py-3">
            <p className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">{s.text}</p>
            <button onClick={s.run} className={btn + " shrink-0 bg-[var(--emerald)] text-white"}>{s.label}</button>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button onClick={() => go("assistant")} className={btn + " bg-white/10 text-white border border-white/20"}><Sparkles size={15} /> Plan next week with PHRONA AI</button>
        <button onClick={() => openNew()} className={btn + " bg-white/10 text-white border border-white/20"}><Plus size={15} /> Capture something new</button>
      </div>
    </section>
    <div className="mt-6 grid gap-6 md:grid-cols-2">
      <section className="rounded-3xl border border-[var(--line)] bg-white p-5 shadow-sm" aria-label="Is the plan realistic">
        <SectionTitle>Is the plan realistic?</SectionTitle>
        {crowded.length ? <ul className="space-y-2.5">{crowded.map(([date, list]) => (
          <li key={date} className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <strong>{fmtDate(date)} — {list.length} due:</strong> {list.map(i => i.title).join(" · ")}. Consider moving one.
          </li>))}</ul>
          : <p className="text-sm text-slate-500">No day in the next two weeks has 3 or more items due. The load looks spread out.</p>}
      </section>
      <section className="rounded-3xl border border-[var(--line)] bg-white p-5 shadow-sm" aria-label="Repeatedly postponed">
        <SectionTitle>Repeatedly postponed</SectionTitle>
        {postponedItems.length ? <ul className="space-y-2.5">{postponedItems.slice(0, 4).map((it: Item) => (
          <li key={it.id} className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{it.title}</span>
            <Badge tone="amber">Postponed {it.snoozeCount}×</Badge>
          </li>))}</ul>
          : <p className="text-sm text-slate-500">Nothing has been postponed. When something is, it will show here so you can shrink or reschedule it kindly.</p>}
      </section>
    </div>
    <div className="stagger mt-6 grid grid-cols-2 lg:grid-cols-4 gap-3">
      {stats.map(([l, v, s]) => <div key={l} className="lift rounded-3xl border border-[var(--line)] bg-white p-5 shadow-sm">
        <p className="text-xs font-extrabold uppercase tracking-widest text-[var(--grey)]">{l}</p>
        <p className="mt-1 text-4xl font-extrabold"><AnimatedNumber value={v} /></p><p className="text-sm text-slate-500">{s}</p></div>)}
    </div>
    <div className="mt-6 grid gap-6 md:grid-cols-2">
      <section className="rounded-3xl border border-[var(--line)] bg-white p-5 shadow-sm" aria-label="Completed in the last 7 days">
        <SectionTitle>Completed — last 7 days</SectionTitle>
        <div className="flex h-36 items-end gap-2">
          {last7.map((d, i) => <div key={d.date} className="flex flex-1 flex-col items-center gap-1.5">
            <span className="text-xs font-bold text-[var(--emerald)]">{d.count || ""}</span>
            <div className="bar-grow w-full rounded-t-lg bg-gradient-to-t from-[var(--emerald)] to-[var(--teal)]" style={{ height: `${Math.max(4, (d.count / maxBar) * 100)}%`, animationDelay: `${i * 70}ms` }} />
            <span className="text-xs font-semibold text-[var(--grey)]">{d.label}</span></div>)}
        </div>
        <p className="mt-3 text-sm text-slate-500">{completed.filter((i: Item) => (diffDays(i.completedAt) ?? -99) >= -6).length} completions this week.</p>
      </section>
      <section className="rounded-3xl border border-[var(--line)] bg-white p-5 shadow-sm" aria-label="Open responsibilities by category">
        <SectionTitle>Categories needing attention</SectionTitle>
        {cats.length ? <div className="space-y-3">{cats.map(({ c, n }, i) => (
          <div key={c}><div className="flex justify-between text-sm font-semibold"><span>{c}</span><span className="text-[var(--grey)]">{n} open</span></div>
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="bar-grow-x h-full w-full origin-left rounded-full bg-[var(--navy)]" style={{ ["--sx" as any]: n / maxCat, animationDelay: `${i * 70}ms` }} /></div></div>
        ))}</div> : <p className="text-sm text-slate-500">No open responsibilities right now.</p>}
        {overdue.length > 0 && <p className="mt-4 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-800">Oldest overdue: “{[...overdue].sort((a: Item, b: Item) => (a.dueDate || "").localeCompare(b.dueDate || ""))[0].title}” ({dueLabel([...overdue].sort((a: Item, b: Item) => (a.dueDate || "").localeCompare(b.dueDate || ""))[0]).toLowerCase()}).</p>}
      </section>
    </div>
  </div>;
}

/* ---------------- settings ---------------- */
function SettingsView(p: any) {
  const { settings, persistSettings, items, goals = [], feedbacks = [], submitFeedback, deleteFeedback, hasDemo, clearDemo, deleteAll, showToast, setAuthMode, setLegal, contexts = [], saveContext, deleteContext, resetPersonalisation } = p;
  const [enquiry, setEnquiry] = useState("");
  const [fbCategory, setFbCategory] = useState("General");
  const [fbMessage, setFbMessage] = useState("");
  const [fbError, setFbError] = useState("");
  const [fbBusy, setFbBusy] = useState(false);
  const [name, setName] = useState(settings.name); const [email, setEmail] = useState(settings.email);
  const [cancelStep, setCancelStep] = useState<0 | 1 | 2>(0);
  useEffect(() => { setName(settings.name); setEmail(settings.email); }, [settings.name, settings.email]);
  const exportData = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), profile: { name: settings.name, email: settings.email, focusArea: settings.focusArea || "" }, items: items.map(({ demo, ...rest }: Item) => rest), goals: goals.map(({ demo, ...rest }: Goal) => rest), rememberedContext: contexts.map(({ demo, ...rest }: ContextEntry) => rest), feedback: feedbacks }, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "phrona-export.json"; a.click();
    URL.revokeObjectURL(a.href); showToast("Your data export has downloaded.");
  };
  const prefRow = (key: keyof Settings["prefs"], label: string, desc: string) => (
    <div className="flex items-center justify-between gap-4 py-3 border-b border-[var(--line)] last:border-0">
      <div><p className="font-semibold text-sm">{label}</p><p className="text-[13px] text-slate-500">{desc}</p></div>
      <Toggle label={label} on={settings.prefs[key]} onChange={v => persistSettings({ ...settings, prefs: { ...settings.prefs, [key]: v } })} />
    </div>
  );
  const plans = [
    ["Free", "Free / forever", ["Today, My Life & Plans & Goals", "Basic reminders & weekly review", "Demonstration PHRONA AI", "Low-bandwidth mode"], true],
    ["Premium", "Regional price TBC", ["Live AI assistance (when launched)", "Advanced anticipation & insights", "Expanded personal context", "More integrations"], false],
    ["Family", "Regional price TBC", ["Shared household responsibilities", "Shared reminders, private boundaries", "Coordinated planning"], false],
    ["Business / Institutional", "By enquiry", ["For employers, schools, banks & telcos", "Member benefit distribution", "Admin & reporting (planned)"], false],
  ] as const;
  const checklist: [string, string, boolean][] = [
    // [control, detail, doneInPrototype]
    ["Core workflows end to end", "Today, My Life, Plans & Goals, Commitments, Finance, Documents, Notifications, Insights and Settings all create, edit, complete and delete real saved records with confirmations and success feedback. No dead-end buttons: unavailable features explain themselves.", true],
    ["Search across your life", "Global search covers responsibilities, commitments and documents (plus finance and goals), with result counts, clear/no-match states and tap-to-open editing.", true],
    ["Daily briefing & weekly review", "Both are generated only from your records: focus-first item, completed/open/coming-up lists, crowded-day and postponed-item detection, with next-step actions.", true],
    ["Feedback mechanism", "General feedback form with category (Settings → Feedback) and flag-incorrect-AI in PHRONA AI, both stored as records you can review and delete. A monitored support inbox still requires a backend.", true],
    ["Accessibility pass", "Visible focus rings, aria labels/pressed/expanded states, 44px touch targets, improved text contrast, reduced-motion and low-bandwidth respect. Independent accessibility audit still recommended before launch.", true],
    ["Onboarding & empty states", "Age gate, skippable 3-step onboarding that stores your focus area, labelled demo data, and empty states that always offer a next action.", true],
    ["Payments & subscriptions", "Plan cards and cancellation flow are interface prototypes with regional-pricing intent. No payment provider, no charges possible. Requires a payment provider, tax handling and receipts.", false],
    ["Push / email notification delivery", "In-app notifications, quiet hours and frequency preferences work. Delivering push or email reminders requires a notification service and device registration.", false],
    ["Demonstration AI parser", "Multi-item capture, continuity answers from your records, goal step breakdown and follow-up drafts — always confirmed by you before saving, missing details asked, never invented.", true],
    ["AI quality evaluation", "Flagged extractions are stored for review. A live model additionally needs accuracy evaluation, abuse controls and cost limits before launch.", false],
    ["Subscription & consumer terms", "Auto-renewal, cancellation and regional-pricing terms are drafted in-app. Final consumer-law wording per market requires legal review.", false],
    ["Support & feedback triage", "Feedback is stored as records in-app. Routing to a monitored inbox, response SLAs and status tracking require backend operations.", false],
    ["Low-bandwidth & regional settings", "Text-first low-bandwidth mode (animation/decoration off), currency selector (NGN, USD, GBP, EUR, KES, GHS, ZAR), timezone and date-format settings, offline banner, voice input only where the browser supports it.", true],
    ["Personal context controls", "Remembered people/preferences/routines labelled Confirmed/Preference/Temporary/Inferred/Uncertain; add, edit, delete, memory on/off and reset personalisation. Inferred is never presented as fact; no training on user data.", true],
    ["Calendar / email / messaging integrations", "Integration-ready only: consent and disconnect UI is shown in Settings, but no calendar, email or messaging connection exists or is claimed. Requires OAuth, platform approval and server-side sync.", false],
    ["Live AI service", "PHRONA AI is a demonstration parser. A live model needs a server-side provider, evaluation of extraction/date accuracy, cost controls and permission checks before launch.", false],
    ["Input validation & sanitisation", "Length limits, trimming, HTML/script stripping, email/date/amount/enum checks, javascript:/data: rejection, disposable-email blocklist, dotfile-name blocking on every form.", true],
    ["XSS protection", "User text is rendered only as text, never as HTML; no dangerouslySetInnerHTML anywhere.", true],
    ["Consent-first tracking", "Nothing tracked before Accept; Decline equally prominent; changeable in Settings → Privacy.", true],
    ["Age gate (13+)", "Checked on-device; under-13 blocked with nothing saved; only a 13+ boolean stored for adults.", true],
    ["Privacy Policy & Terms", "Linked from sign-up, profile and Settings. Drafts — legal review still required.", true],
    ["Masked error messages", "Users see a generic message + reference ID (PHR-XXXXXX); detail goes only to the log function.", true],
    ["Upload safety", "File uploads are disabled entirely in this app — nothing to execute, scan or leak. If uploads are added: PDF/PNG/JPG only, 5 MB max, extension + MIME checks, reject executables/scripts/dotfiles, virus-scan server-side, serve from isolated storage.", true],
    ["Export & delete-all", "Data minimisation: export or permanently delete everything, with confirmations.", true],
    ["Login lockout policy (UI demo)", "Demonstrated in the prototype login: 3 failed attempts → 5-minute wait, escalating 5/10/20/40 minutes. Must be enforced server-side per account + IP.", false],
    ["Remove unused packages; update dependencies", "Prune the dependency tree, pin versions, run automated audit/updates in CI.", false],
    ["Debug mode off in production", "Production builds only; no stack traces, source maps or verbose errors to users.", false],
    ["Real authentication & authorisation", "Proper sign-up/login, email verification, unique email constraint (one account per email), sessions with secure httpOnly cookies.", false],
    ["Password hashing", "Argon2id (preferred) or bcrypt with per-user salt, server-side only. Never store or log plaintext passwords.", false],
    ["Multi-tenant row-level security", "Every record carries user_id; database policies enforce users see and change only their own data; authorisation checked on every request.", false],
    ["Server rate limiting & bot protection", "Rate limits on auth/API endpoints, CAPTCHA on sign-up, disposable-email and bot checks server-side.", false],
    ["Password reset expiry", "Single-use, hashed reset tokens expiring in at most 5 minutes; invalidate sessions on reset.", false],
    ["Secrets & API keys", "All keys in server environment variables, never in frontend code or the repo; rotate on exposure; verify env config at deploy.", false],
    ["Block dotfiles & exposed files", "Server must refuse .env, .git and other dotfiles/config; audit public directory before launch.", false],
    ["Admin routes & API endpoints", "Auth + role checks on admin routes; CORS allowlist, CSRF protection, security headers (CSP, HSTS, X-Content-Type-Options), strict request schemas.", false],
    ["ORM & safe database access", "ORM with parameterised queries only (no string-built SQL), least-privilege DB credentials, TLS to the database.", false],
    ["Indexed high-traffic fields", "Indexes on user_id, due_date and status (and composite user_id+due_date) before scale.", false],
    ["Encrypted backups & restore tests", "Automated encrypted backups with tested restores; never test against the production database — use a temporary database.", false],
    ["Blue-green deployment & rollback", "Blue-green (or canary) releases with instant rollback so no update can break the live app; health checks before traffic switches.", false],
    ["Domain, DNS & TLS protection", "Registrar lock, DNSSEC where available, HSTS, automatic certificate renewal, subdomain takeover checks.", false],
    ["Audit logs & monitoring", "Server-side audit trail for auth and destructive actions, alerting on anomalies, masked errors correlated by reference ID.", false],
    ["Legal review", "Privacy policy, terms, subscription terms and age policy reviewed by a qualified lawyer for each launch jurisdiction.", false],
  ];
  const launchGroupOf = (title: string): string => {
    if (/^(Core workflows|Search across|Daily briefing|Feedback mechanism|Accessibility|Onboarding|Low-bandwidth|Personal context|Calendar|Payments|Push)/.test(title)) return "Product";
    if (/^(Demonstration AI|AI quality|Live AI)/.test(title)) return "AI";
    if (/^(Consent|Age gate|Privacy Policy|Subscription & consumer|Legal review)/.test(title)) return "Legal";
    if (/^(Remove unused|Debug|Indexed|Encrypted|Blue-green|Domain|Audit logs|Support & feedback)/.test(title)) return "Ops";
    return "Security";
  };
  const launchGroups = ["Product", "Security", "AI", "Legal", "Ops"].map(g => ({ group: g, rows: checklist.filter(([t]) => launchGroupOf(t) === g) }));
  const launchDone = checklist.filter(([, , d]) => d).length;
  return <div className="rise space-y-6">
    <PageHead title="Settings" sub="Profile, preferences, privacy, plan, feedback, launch readiness and your data." />

    <Collapsible title="Profile & account">
      <p className="mb-4 rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-[13px] text-amber-800">
        Prototype account system: sign-up, login and password recovery are interface prototypes only — there is no real authentication backend yet, and anyone with this app's link can see its shared records. Don't store sensitive information here.
      </p>
      {settings.signedIn ? (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Badge tone="green">Signed in (prototype)</Badge><span className="text-sm font-semibold [overflow-wrap:anywhere]">{settings.name} · {settings.email}</span>
          <button onClick={() => { persistSettings({ ...settings, signedIn: false }); showToast("Signed out of the prototype account."); }} className={btnGhost}><LogOut size={15} /> Log out</button>
        </div>
      ) : (
        <div className="mb-4 flex flex-wrap gap-2">
          <button onClick={() => setAuthMode("login")} className={btnPrimary}>Log in</button>
          <button onClick={() => setAuthMode("signup")} className={btnGhost}>Sign up</button>
          <button onClick={() => setAuthMode("recover")} className={btnGhost}>Forgot password</button>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className={labelCls} htmlFor="set-name">Display name</label><input id="set-name" maxLength={LIMITS.name} className={inputCls} value={name} onChange={e => setName(e.target.value)} placeholder="Your name" /></div>
        <div><label className={labelCls} htmlFor="set-email">Email</label><input id="set-email" type="email" maxLength={LIMITS.email} className={inputCls} value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" /></div>
        <div><label className={labelCls} htmlFor="set-focus">Focus area (shown in your daily briefing)</label>
          <select id="set-focus" className={inputCls} value={settings.focusArea || ""} onChange={e => { persistSettings({ ...settings, focusArea: e.target.value }); showToast(e.target.value ? `Focus area set to “${e.target.value}”.` : "Focus area cleared."); }}>
            <option value="">No focus area</option>
            {["Work responsibilities", "Family & commitments", "Bills & money", "Documents & admin", "Goals & projects", "A bit of everything"].map(f => <option key={f}>{f}</option>)}
          </select></div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button className={btnPrimary} onClick={() => {
          if (email.trim()) { const err = validateEmail(email); if (err) { showToast(err); return; } }
          persistSettings({ ...settings, name: cleanText(name, LIMITS.name), email: email.trim().toLowerCase() }, true);
        }}>Save profile</button>
        <button onClick={() => setLegal("privacy")} className={btnGhost}>Privacy Policy</button>
        <button onClick={() => setLegal("terms")} className={btnGhost}>Terms of Use</button>
      </div>
      <p className="mt-3 text-[13px] text-slate-500">One account per email address. Disposable email addresses are not accepted.</p>
    </Collapsible>

    <div className="grid gap-6 md:grid-cols-2">
      <Collapsible title="Notification preferences">
        {prefRow("urgent", "Urgent alerts", "Overdue items and expired documents")}
        {prefRow("important", "Important alerts", "Things due today")}
        {prefRow("upcoming", "Upcoming reminders", "Deadlines within a few days")}
        {prefRow("weeklyDigest", "Weekly digest", "A calm summary once a week")}
        <div className="py-3 border-b border-[var(--line)]">
          <div className="flex items-center justify-between gap-4">
            <div><p className="font-semibold text-sm">Quiet hours</p>
              <p className="text-[13px] text-slate-500">Non-urgent reminders wait until quiet hours end. Preparation and follow-up reminders respect this too.</p></div>
            <Toggle label="Quiet hours" on={!!settings.quietHours?.enabled} onChange={v => persistSettings({ ...settings, quietHours: { start: "22:00", end: "07:00", ...settings.quietHours, enabled: v } })} />
          </div>
          {settings.quietHours?.enabled && <div className="mt-3 grid grid-cols-2 gap-3">
            <div><label className={labelCls} htmlFor="qh-start">Quiet from</label>
              <input id="qh-start" type="time" className={inputCls} value={settings.quietHours.start} onChange={e => persistSettings({ ...settings, quietHours: { ...settings.quietHours, start: e.target.value } })} /></div>
            <div><label className={labelCls} htmlFor="qh-end">Until</label>
              <input id="qh-end" type="time" className={inputCls} value={settings.quietHours.end} onChange={e => persistSettings({ ...settings, quietHours: { ...settings.quietHours, end: e.target.value } })} /></div>
          </div>}
        </div>
        <div className="py-3">
          <label className={labelCls} htmlFor="rem-freq">Reminder frequency</label>
          <select id="rem-freq" className={inputCls} value={settings.reminderFrequency || "Balanced"} onChange={e => persistSettings({ ...settings, reminderFrequency: e.target.value })}>
            <option>Minimal — only what prevents a problem</option><option>Balanced</option><option>Thorough — preparation + follow-up nudges</option>
          </select>
          <p className="mt-1.5 text-[13px] text-slate-500">Per-item reminder types (Standard, Preparation, Follow-up, Escalating) are set when you add or edit a responsibility. Escalating is reserved for genuinely important items.</p>
        </div>
      </Collapsible>
      <Collapsible title="Privacy">
        <div className="py-3 border-b border-[var(--line)]">
          <p className="font-semibold text-sm">Tracking consent: {settings.consent === "accepted" ? "Accepted" : settings.consent === "declined" ? "Declined — no tracking" : "Not chosen yet"}</p>
          <p className="text-[13px] text-slate-500">Nothing is tracked before you accept. Change your choice any time — no dark patterns.</p>
          <div className="mt-2.5 flex gap-2">
            <button onClick={() => persistSettings({ ...settings, consent: "accepted" })} aria-pressed={settings.consent === "accepted"} className={settings.consent === "accepted" ? btnPrimary : btnGhost}>Accept</button>
            <button onClick={() => persistSettings({ ...settings, consent: "declined", privacy: { ...settings.privacy, analytics: false } })} aria-pressed={settings.consent === "declined"} className={settings.consent === "declined" ? btnPrimary : btnGhost}>Decline</button>
          </div>
        </div>
        <div className="flex items-center justify-between gap-4 py-3 border-b border-[var(--line)]">
          <div><p className="font-semibold text-sm">Anonymous usage analytics</p><p className="text-[13px] text-slate-500">{settings.consent === "accepted" ? "Off by default. Nothing is collected in this prototype." : "Unavailable until you accept tracking consent above."}</p></div>
          <Toggle label="Anonymous usage analytics" on={settings.consent === "accepted" && settings.privacy.analytics} onChange={v => { if (settings.consent !== "accepted") { showToast("Accept tracking consent first — nothing runs without it."); return; } persistSettings({ ...settings, privacy: { ...settings.privacy, analytics: v } }); }} />
        </div>
        <div className="flex items-center justify-between gap-4 py-3">
          <div><p className="font-semibold text-sm">Family sharing</p><p className="text-[13px] text-slate-500">Requires the Family plan and explicit consent from everyone involved.</p></div>
          <Toggle label="Family sharing" on={settings.privacy.familySharing} onChange={v => persistSettings({ ...settings, privacy: { ...settings.privacy, familySharing: v } })} />
        </div>
      </Collapsible>
    </div>

    <Collapsible title="Accessibility, region & low bandwidth">
      <div className="flex items-center justify-between gap-4 py-3 border-b border-[var(--line)]">
        <div><p className="font-semibold text-sm">Low-bandwidth mode</p>
          <p className="text-[13px] text-slate-500">Text-first: animations and decorative effects off, calmer screens for expensive data, entry-level phones and unreliable connections. It turns on by default when your device reports data-saver, a 2G connection or reduced motion — your saved choice here always wins.</p></div>
        <Toggle label="Low-bandwidth mode" on={!!settings.lowBandwidth} onChange={v => { persistSettings({ ...settings, lowBandwidth: v }); showToast(v ? "Low-bandwidth mode on — text-first, animation off." : "Low-bandwidth mode off."); }} />
      </div>
      <div className="grid gap-3 pt-4 sm:grid-cols-3">
        <div><label className={labelCls} htmlFor="set-currency">Currency</label>
          <select id="set-currency" className={inputCls} value={settings.currencyCode || "NGN"} onChange={e => persistSettings({ ...settings, currencyCode: e.target.value })}>
            {Object.keys(CURRENCIES).map(c => <option key={c} value={c}>{c} ({CURRENCIES[c].trim()})</option>)}
          </select><p className="mt-1 text-xs text-slate-500">Used for new obligations and totals. Existing records keep their own currency.</p></div>
        <div><label className={labelCls} htmlFor="set-tz">Timezone</label>
          <select id="set-tz" className={inputCls} value={settings.timezone || ""} onChange={e => persistSettings({ ...settings, timezone: e.target.value })}>
            <option value="">Device timezone</option>
            {["Africa/Lagos", "Africa/Accra", "Africa/Nairobi", "Africa/Johannesburg", "Europe/London", "Europe/Paris", "America/New_York", "America/Los_Angeles", "Asia/Dubai", "Asia/Kolkata"].map(tz => <option key={tz} value={tz}>{tz.replace("_", " ")}</option>)}
          </select></div>
        <div><label className={labelCls} htmlFor="set-datefmt">Date format</label>
          <select id="set-datefmt" className={inputCls} value={settings.dateFormat || "dmy"} onChange={e => persistSettings({ ...settings, dateFormat: e.target.value })}>
            <option value="dmy">Day / Month / Year</option><option value="mdy">Month / Day / Year</option><option value="iso">ISO (YYYY-MM-DD)</option>
          </select></div>
      </div>
      <p className="mt-4 flex items-start gap-2 rounded-2xl bg-slate-50 px-4 py-3 text-[13px] leading-relaxed text-slate-600">
        <Globe size={16} className="mt-0.5 shrink-0 text-[var(--emerald)]" />
        PHRONA is designed mobile-first for developed and developing economies alike: lightweight screens, no heavy media, graceful offline messaging, and regional pricing rather than converted US prices.
      </p>
    </Collapsible>

    <Collapsible title="Personal context — what PHRONA remembers" defaultOpen={false}>
      <ContextPanel contexts={contexts} settings={settings} persistSettings={persistSettings} saveContext={saveContext} deleteContext={deleteContext} resetPersonalisation={resetPersonalisation} />
    </Collapsible>

    <Collapsible title="Integrations" defaultOpen={false}>
      <p className="text-sm leading-relaxed text-slate-600">Integration-ready, honestly labelled: <strong>none of these are connected</strong> in this prototype. When they launch, each will ask only for the permissions it needs, show its sync status, and be disconnectable here. PHRONA will never act through an integration without your approval.</p>
      <div className="mt-4 divide-y divide-[var(--line)]">
        {[["Calendar (Google / Outlook)", "See deadlines alongside your events"], ["Email (Gmail / Outlook)", "Turn messages you choose into responsibilities"], ["Messaging platforms", "Capture commitments where they are made"], ["Cloud storage & documents", "Extract expiry dates with your confirmation"]].map(([name, desc]) => (
          <div key={name} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="min-w-0"><p className="text-sm font-bold">{name}</p><p className="text-[13px] text-slate-500">{desc}</p></div>
            <div className="flex items-center gap-2"><Badge tone="amber">Coming — not connected</Badge>
              <button onClick={() => showToast(`${name} is integration-ready but not connected. No access was requested and nothing was shared.`)} className={btnGhost}>Connect</button>
              <button onClick={() => showToast(`${name} is not connected, so there is nothing to disconnect. When integrations launch, disconnecting here will revoke access immediately.`)} className={btnGhost} aria-label={`Disconnect ${name} (not connected)`}>Disconnect</button></div>
          </div>
        ))}
      </div>
    </Collapsible>

    <Collapsible title="Plan">
      <p className="mb-4 text-sm leading-relaxed text-slate-600"><strong>Regional pricing:</strong> paid prices will be set for each market's purchasing power and local payment methods — not simply converted from US dollars. Basic functionality will never depend on expensive AI usage.</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {plans.map(([name2, price, feats, current]) => (
          <div key={name2} className={`rounded-3xl p-6 shadow-sm ${current ? "bg-[var(--navy)] text-white" : "border border-[var(--line)] bg-white"}`}>
            <div className="flex items-center justify-between"><h3 className="font-extrabold">{name2}</h3>{current && <Badge tone="teal">Current</Badge>}</div>
            <p className="mt-1 text-xl font-extrabold [overflow-wrap:anywhere]">{price}</p>
            <ul className={`mt-3 space-y-1.5 text-sm ${current ? "text-slate-300" : "text-slate-500"}`}>{feats.map(f => <li key={f}>✓ {f}</li>)}</ul>
            {!current && <button onClick={() => name2.startsWith("Business") ? setEnquiry("open") : showToast(`${name2} is not available yet — regional pricing and payments will be added with a real payment provider. No charge was made.`)} className={btnGhost + " mt-4 w-full justify-center"}>{name2.startsWith("Business") ? "Make an enquiry" : `Upgrade to ${name2}`}</button>}
          </div>
        ))}
      </div>
      {enquiry && <form className="msg-in mt-3 rounded-3xl border border-teal-200 bg-teal-50 p-6" onSubmit={async e => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const org = cleanText(fd.get("org"), 100); const em = String(fd.get("email") || "").trim();
          const msg = cleanText(fd.get("msg"), 600);
          const emailErr = validateEmail(em);
          if (!org) { showToast("Please add your organisation name."); return; }
          if (emailErr) { showToast(emailErr); return; }
          await submitFeedback("Business enquiry", `${org} (${em})${msg ? ` — ${msg}` : ""}`);
          setEnquiry("sent");
        }}>
        <h3 className="font-extrabold">Business / institutional enquiry</h3>
        {enquiry === "sent" ? <p className="mt-2 text-sm leading-relaxed text-teal-900">Thanks — saved as a feedback record in this app (see Settings → Feedback); nothing was emailed. Before launch this form will route to a monitored partnerships inbox.</p>
        : <>
          <p className="mt-1 text-sm text-slate-600">For employers, educational institutions, banks, telecoms and insurers exploring PHRONA as a member or employee benefit.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div><label className={labelCls} htmlFor="enq-org">Organisation *</label><input id="enq-org" name="org" required maxLength={100} className={inputCls} /></div>
            <div><label className={labelCls} htmlFor="enq-email">Work email *</label><input id="enq-email" name="email" required type="email" maxLength={254} className={inputCls} /></div>
            <div className="sm:col-span-2"><label className={labelCls} htmlFor="enq-msg">What are you exploring?</label><textarea id="enq-msg" name="msg" rows={3} maxLength={600} className={inputCls} /></div>
          </div>
          <div className="mt-4 flex gap-2"><button type="submit" className={btnPrimary}>Save enquiry (prototype)</button>
            <button type="button" onClick={() => setEnquiry("")} className={btnGhost}>Cancel</button></div>
        </>}
      </form>}
      <div className="mt-3 rounded-3xl border border-[var(--line)] bg-white p-6 shadow-sm">
        <h3 className="font-extrabold">Subscription terms &amp; cancellation</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-slate-600">
          <li>Prices marked “Regional price TBC” are not final and cannot be charged in this prototype. Final prices will be regional, not converted US prices.</li>
          <li>When paid plans launch, the exact price and billing period will be shown before you pay.</li>
          <li>Paid subscriptions auto-renew each period until cancelled. You can cancel any time; access continues until the end of the paid period, with no further charges after that.</li>
        </ul>
        {cancelStep === 0 && <button onClick={() => setCancelStep(1)} className={btnGhost + " mt-4"}>Cancel subscription</button>}
        {cancelStep === 1 && <div className="msg-in mt-4 rounded-2xl bg-amber-50 border border-amber-200 p-4">
          <p className="font-bold text-sm">Are you sure you want to cancel?</p>
          <p className="mt-1 text-sm text-slate-600">You're on the Free plan and no payment provider is integrated yet, so there is no real billing to cancel. Once payments are live, confirming here will cancel through the payment provider and access will continue until the end of the paid period.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={() => setCancelStep(2)} className={btn + " bg-red-600 text-white"}>Yes, cancel my subscription</button>
            <button onClick={() => setCancelStep(0)} className={btnGhost}>Keep my plan</button>
          </div></div>}
        {cancelStep === 2 && <div className="mt-4 rounded-2xl bg-slate-50 p-4">
          <p className="text-sm text-slate-600"><strong>Nothing was cancelled or charged</strong> — no active paid subscription exists in this prototype. This flow is ready to connect to the payment provider at launch.</p>
          <button onClick={() => setCancelStep(0)} className={btnGhost + " mt-3"}>Done</button></div>}
      </div>
    </Collapsible>

    <Collapsible title="Feedback">
      <p className="text-sm leading-relaxed text-slate-600">Tell us what works, what's broken, or what PHRONA got wrong. Feedback is <strong>stored as a record in this app</strong> (visible to anyone with the app link, like all records here) — it is not emailed. Flagging an incorrect AI reply in PHRONA AI lands here too, under “AI extraction”.</p>
      <form className="mt-4" onSubmit={async e => {
        e.preventDefault();
        if (!cleanText(fbMessage, 1000)) { setFbError("Please write a little feedback first — a sentence is enough."); return; }
        setFbError(""); setFbBusy(true);
        const ok = await submitFeedback(fbCategory, fbMessage);
        setFbBusy(false);
        if (ok) setFbMessage("");
      }}>
        <div className="grid gap-3 sm:grid-cols-[220px_1fr]">
          <div><label className={labelCls} htmlFor="fb-category">Category</label>
            <select id="fb-category" className={inputCls} value={fbCategory} onChange={e => setFbCategory(e.target.value)}>
              {FEEDBACK_CATEGORIES.map(c => <option key={c}>{c}</option>)}
            </select></div>
          <div><label className={labelCls} htmlFor="fb-message">Your feedback *</label>
            <textarea id="fb-message" rows={3} maxLength={1000} className={inputCls} value={fbMessage}
              onChange={e => { setFbMessage(e.target.value); setFbError(""); }}
              placeholder="e.g. The weekly review missed a bill, or: search should find people too…" /></div>
        </div>
        {fbError && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">{fbError}</p>}
        <button type="submit" disabled={fbBusy} className={btnPrimary + " mt-4 !py-3"}><Send size={15} /> {fbBusy ? "Saving…" : "Save feedback"}</button>
      </form>
      <div className="mt-6">
        <h3 className="text-sm font-extrabold">Saved feedback ({feedbacks.length})</h3>
        {feedbacks.length ? <ul className="stagger mt-3 space-y-2.5">
          {feedbacks.map((f: FeedbackEntry) => (
            <li key={f.id} className="flex items-start gap-3 rounded-2xl border border-[var(--line)] bg-white p-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap gap-1.5"><Badge tone="teal">{f.category}</Badge>{f.createdAt && <Badge>{fmtDate(f.createdAt)}</Badge>}</div>
                <p className="mt-1.5 text-sm text-slate-600 [overflow-wrap:anywhere]">{f.message}</p>
              </div>
              <button onClick={() => deleteFeedback(f)} aria-label={`Delete feedback: ${f.message.slice(0, 40)}`} className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-700"><Trash2 size={16} /></button>
            </li>
          ))}
        </ul> : <p className="mt-2 text-sm text-slate-500">No feedback saved yet. Yours will appear here so you can confirm it landed.</p>}
      </div>
    </Collapsible>

    <Collapsible title="Launch Readiness">
      <p className="text-sm leading-relaxed text-slate-600">An honest checklist, grouped by <strong>Product, Security, AI, Legal and Ops</strong>. <strong>Done in prototype</strong> means it genuinely works here today. <strong>Requires production backend</strong> means it cannot exist in this prototype and must be built server-side before a public launch. No real authentication, payments, integrations or live AI are claimed, and no security certifications. File uploads are disabled for safety.</p>
      <div className="mt-4 rounded-2xl bg-slate-50 px-4 py-3.5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <p className="text-sm font-bold">{launchDone} of {checklist.length} items done in prototype</p>
          <p className="text-sm text-slate-500">{checklist.length - launchDone} require a production backend</p>
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={launchDone} aria-valuemin={0} aria-valuemax={checklist.length} aria-label="Launch readiness items done in prototype">
          <div className="goal-bar h-full w-full origin-left rounded-full bg-gradient-to-r from-[var(--emerald)] to-[var(--teal)]" style={{ transform: `scaleX(${checklist.length ? launchDone / checklist.length : 0})` }} />
        </div>
        <p className="mt-2 text-[13px] text-slate-500">Verdict: ready for private prototype testing. <strong>Not ready for public launch</strong> until the production-backend items below are built — especially real accounts with per-user isolation.</p>
      </div>
      {launchGroups.map(({ group, rows }) => (
        <section key={group} aria-label={`Launch readiness: ${group}`} className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-extrabold">{group}</h3>
            <span className="text-[13px] font-semibold text-slate-500">{rows.filter(([, , d]) => d).length}/{rows.length} done in prototype</span>
          </div>
          <div className="mt-1 divide-y divide-[var(--line)]">
            {rows.map(([title, detail, done]) => (
              <div key={title} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0"><p className="text-sm font-bold">{title}</p>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-slate-500">{detail}</p></div>
                <span className="shrink-0">{done ? <Badge tone="green">Done in prototype</Badge> : <Badge tone="amber">Requires production backend</Badge>}</span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </Collapsible>

    <Collapsible title="Your data">
      <div className="flex flex-wrap gap-2">
        <button onClick={exportData} className={btnGhost}><Download size={15} /> Export data (JSON)</button>
        {hasDemo && <button onClick={clearDemo} className={btnGhost}><EyeOff size={15} /> Clear demonstration data</button>}
        <button onClick={deleteAll} className={btn + " bg-red-50 text-red-700 border border-red-200"}><Trash2 size={15} /> Delete all data</button>
      </div>
      <div className="mt-5 rounded-2xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-600">
        <p className="flex items-center gap-2 font-bold text-[var(--ink)]"><ShieldCheck size={16} className="text-[var(--emerald)]" /> Security &amp; prototype status</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Records are saved through this app's shared storage so they survive reloads. There are no user accounts isolating data yet — anyone with the link can view and edit.</li>
          <li>The assistant is a demonstration parser, not a live AI. No API keys are used or exposed.</li>
          <li>No payments, bank access, or message access. No security certifications are claimed.</li>
          <li>Before production: real authentication with per-user isolation, encrypted storage, a live AI provider, notification delivery, and a payment provider.</li>
        </ul>
        <p className="mt-3 serif italic">PHRONA — from φρόνησις, practical wisdom. Know what matters. Stay ahead. Get things done.</p>
      </div>
    </Collapsible>
  </div>;
}

/* ---------------- modals ---------------- */
function Overlay({ children, label }: any) {
  return <div role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-50 overflow-y-auto bg-[var(--navy)]/60 backdrop-blur-sm px-3 pb-6 pt-[max(1rem,var(--safe-area-inset-top))]">
    <div className="flex min-h-full items-center justify-center py-4">{children}</div></div>;
}
function ItemForm({ form, categories = CATEGORIES, close, save }: any) {
  const [d, setD] = useState<Item>(form.draft);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setD(prev => ({ ...prev, [k]: v }));
  const kindLabel: Record<Kind, string> = { responsibility: "Responsibility", commitment: "Commitment", finance: "Financial obligation", document: "Document" };
  const submit = async () => {
    const { item, error: err } = sanitizeItem(d);
    if (err) { setError(err); return; }
    setError(""); setBusy(true);
    try { await save(item); } catch (e) { setError(maskedError("itemFormSave", e)); }
    setBusy(false);
  };
  return <Overlay label={`${form.isNew ? "New" : "Edit"} ${kindLabel[d.kind as Kind]}`}>
    <div className="rise w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-xl font-extrabold">{form.isNew ? "Quick Add" : `Edit ${kindLabel[d.kind as Kind].toLowerCase()}`}</h2>
        <button onClick={close} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={20} /></button>
      </div>
      {form.isNew && <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-1.5" role="tablist" aria-label="Type">
        {(Object.keys(kindLabel) as Kind[]).map(k => <button key={k} role="tab" aria-selected={d.kind === k}
          onClick={() => setD(prev => ({ ...prev, kind: k, subtype: k === "finance" ? "Bill" : k === "document" ? "Passport" : "" }))}
          className={`rounded-xl px-2 py-2 text-[13px] font-bold ${d.kind === k ? "bg-[var(--navy)] text-white" : "bg-slate-100 text-slate-600"}`}>{kindLabel[k].replace("Financial obligation", "Finance")}</button>)}
      </div>}
      <div className="mt-4 space-y-3.5">
        <div><label className={labelCls} htmlFor="f-title">Title *</label>
          <input id="f-title" autoFocus maxLength={LIMITS.title} className={inputCls} value={d.title} onChange={e => set("title", e.target.value)} placeholder={d.kind === "commitment" ? "What did you promise?" : d.kind === "finance" ? "e.g. Electricity bill" : d.kind === "document" ? "e.g. Passport" : "What needs doing?"} /></div>
        <div><label className={labelCls} htmlFor="f-desc">Description</label>
          <textarea id="f-desc" rows={2} maxLength={LIMITS.description} className={inputCls} value={d.description || ""} onChange={e => set("description", e.target.value)} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={labelCls} htmlFor="f-due">{d.kind === "document" ? "Expiry date *" : "Due date"}</label>
            <input id="f-due" type="date" className={inputCls} value={d.dueDate || ""} onChange={e => set("dueDate", e.target.value)} /></div>
          <div><label className={labelCls} htmlFor="f-pri">Priority</label>
            <select id="f-pri" className={inputCls} value={d.priority} onChange={e => set("priority", e.target.value)}><option>High</option><option>Medium</option><option>Low</option></select></div>
          {d.kind === "responsibility" && <div><label className={labelCls} htmlFor="f-cat">Category</label>
            <select id="f-cat" className={inputCls} value={d.category} onChange={e => set("category", e.target.value)}>{categories.map((c: string) => <option key={c}>{c}</option>)}</select></div>}
          {d.kind === "finance" && <>
            <div><label className={labelCls} htmlFor="f-sub">Type</label>
              <select id="f-sub" className={inputCls} value={d.subtype} onChange={e => set("subtype", e.target.value)}>
                {["Bill", "Subscription", "Recurring payment", "Trial expiry", "Expected expense"].map(s => <option key={s}>{s}</option>)}</select></div>
            <div><label className={labelCls} htmlFor="f-amt">Amount *</label>
              <input id="f-amt" type="number" min="0" step="0.01" className={inputCls} value={d.amount ?? ""} onChange={e => set("amount", e.target.value === "" ? undefined : parseFloat(e.target.value))} placeholder="0.00" /></div>
            <div><label className={labelCls} htmlFor="f-cur">Currency</label>
              <select id="f-cur" className={inputCls} value={d.currency} onChange={e => set("currency", e.target.value)}>{Object.entries(CURRENCIES).map(([code, sym]) => <option key={code} value={sym}>{code} ({sym.trim()})</option>)}</select></div>
          </>}
          {d.kind === "document" && <>
            <div><label className={labelCls} htmlFor="f-dsub">Document type</label>
              <select id="f-dsub" className={inputCls} value={d.subtype} onChange={e => set("subtype", e.target.value)}>
                {["Passport", "ID document", "Insurance", "Licence", "Contract", "Warranty", "Other"].map(s => <option key={s}>{s}</option>)}</select></div>
            <div><label className={labelCls} htmlFor="f-warn">Warn me (days ahead)</label>
              <input id="f-warn" type="number" min="1" max="365" className={inputCls} value={d.warningDays ?? 30} onChange={e => set("warningDays", parseInt(e.target.value) || 30)} /></div>
          </>}
          {(d.kind === "responsibility" || d.kind === "commitment") &&
            <div><label className={labelCls} htmlFor="f-person">{d.kind === "commitment" ? "Promised to" : "Related person / organisation"}</label>
              <input id="f-person" maxLength={LIMITS.person} className={inputCls} value={d.person || ""} onChange={e => set("person", e.target.value)} /></div>}
          {d.kind === "commitment" && <div><label className={labelCls} htmlFor="f-made">Date promised</label>
            <input id="f-made" type="date" className={inputCls} value={d.madeDate || ""} onChange={e => set("madeDate", e.target.value)} /></div>}
          {d.kind !== "document" && <>
            <div><label className={labelCls} htmlFor="f-rec">Recurring</label>
              <select id="f-rec" className={inputCls} value={d.recurring} onChange={e => set("recurring", e.target.value)}>{["None", "Daily", "Weekly", "Monthly", "Yearly"].map(s => <option key={s}>{s}</option>)}</select></div>
            <div><label className={labelCls} htmlFor="f-rem">Reminder</label>
              <select id="f-rem" className={inputCls} value={d.reminder} onChange={e => set("reminder", e.target.value)}>{["None", "Same day", "1 day before", "2 days before", "3 days before", "1 week before"].map(s => <option key={s}>{s}</option>)}</select></div>
            <div><label className={labelCls} htmlFor="f-remtype">Reminder type</label>
              <select id="f-remtype" className={inputCls} value={d.reminderType || "Standard"} onChange={e => set("reminderType", e.target.value)}>
                <option>Standard</option><option>Preparation</option><option>Follow-up</option><option>Escalating</option></select>
              <p className="mt-1 text-xs text-slate-500">Preparation = get ready early. Follow-up = chase gently. Escalating = genuinely important only.</p></div>
          </>}
        </div>
        <div><label className={labelCls} htmlFor="f-notes">Notes</label>
          <textarea id="f-notes" rows={2} maxLength={LIMITS.notes} className={inputCls} value={d.notes || ""} onChange={e => set("notes", e.target.value)} /></div>
        {error && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">{error}</p>}
      </div>
      <div className="mt-6 flex gap-2">
        <button onClick={submit} disabled={busy} className={btnPrimary + " flex-1 justify-center !py-3"}>{busy ? "Saving…" : form.isNew ? `Add ${kindLabel[d.kind as Kind].toLowerCase()}` : "Save changes"}</button>
        <button onClick={close} className={btnGhost + " !py-3"}>Cancel</button>
      </div>
    </div>
  </Overlay>;
}
function ConfirmModal({ title, body, actionLabel, run, close }: any) {
  return <Overlay label={title}>
    <div className="rise w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-red-50 text-red-600"><AlertTriangle size={20} /></span>
      <h2 className="mt-3 text-lg font-extrabold">{title}</h2>
      <p className="mt-1.5 text-sm text-slate-500 [overflow-wrap:anywhere]">{body}</p>
      <div className="mt-5 flex gap-2">
        <button onClick={() => { run(); close(); }} className={btn + " flex-1 justify-center bg-red-600 text-white !py-2.5"}>{actionLabel}</button>
        <button onClick={close} className={btnGhost + " flex-1 justify-center !py-2.5"}>Keep it</button>
      </div>
    </div>
  </Overlay>;
}
function AuthModal({ mode, setMode, setLegal, close, done }: any) {
  const [name, setName] = useState(""); const [email, setEmail] = useState(""); const [pw, setPw] = useState("");
  const [showPw, setShowPw] = useState(false); const [error, setError] = useState(""); const [sent, setSent] = useState(false);
  /* Lockout policy demonstration only (prototype): 3 failed attempts →
     5-minute wait, escalating 5/10/20/40. Real enforcement is server-side. */
  const [fails, setFails] = useState(0); const [lockLevel, setLockLevel] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0); const [, setTick] = useState(0);
  const lockMins = [5, 10, 20, 40][Math.min(lockLevel, 3)];
  const lockedSecs = Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000));
  useEffect(() => {
    if (!lockedUntil) return;
    const t = setInterval(() => setTick(x => x + 1), 1000);
    return () => clearInterval(t);
  }, [lockedUntil]);
  const titles = { login: "Log in", signup: "Create your account", recover: "Recover password" };
  const fail = (msg: string) => {
    if (mode !== "login") { setError(msg); return; }
    const n = fails + 1;
    if (n >= 3) {
      setLockedUntil(Date.now() + lockMins * 60000); setLockLevel(l => l + 1); setFails(0);
      setError(`Too many failed attempts. Demonstration lockout: please wait ${lockMins} minutes before trying again.`);
    } else { setFails(n); setError(`${msg} (Attempt ${n} of 3 before a ${lockMins}-minute wait — policy demonstration.)`); }
  };
  const submit = () => {
    if (lockedSecs > 0) { setError(`Locked. Please wait ${Math.floor(lockedSecs / 60)}m ${lockedSecs % 60}s (policy demonstration).`); return; }
    const emailErr = validateEmail(email);
    if (emailErr) { fail(emailErr); return; }
    if (mode === "recover") { setSent(true); return; }
    if (mode === "signup" && !cleanText(name, LIMITS.name)) { setError("Please enter your name."); return; }
    if (pw.length < 6 || pw.length > 128) { fail("Password must be 6–128 characters (prototype check only)."); return; }
    done(cleanText(name, LIMITS.name), email.trim().toLowerCase());
  };
  return <Overlay label={titles[mode as keyof typeof titles]}>
    <div className="rise w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-2.5"><Logo size={30} /><h2 className="text-lg font-extrabold">{titles[mode as keyof typeof titles]}</h2></div>
        <button onClick={close} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={20} /></button>
      </div>
      <p className="mt-3 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-[13px] text-amber-800">Prototype only — no real account is created and your password is not stored or sent anywhere.</p>
      {sent ? <div className="mt-4">
        <p className="text-sm text-slate-600">In the production app, a single-use recovery link expiring within <strong>5 minutes</strong> would be emailed to <strong>{email}</strong>. Nothing was sent in this prototype.</p>
        <button onClick={close} className={btnPrimary + " mt-4 w-full justify-center !py-3"}>Done</button></div>
      : <div className="mt-4 space-y-3.5">
        {mode === "signup" && <div><label className={labelCls} htmlFor="a-name">Name</label><input id="a-name" maxLength={LIMITS.name} className={inputCls} value={name} onChange={e => setName(e.target.value)} autoComplete="name" /></div>}
        <div><label className={labelCls} htmlFor="a-email">Email</label><input id="a-email" type="email" maxLength={LIMITS.email} className={inputCls} value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" />
          {mode === "signup" && <p className="mt-1 text-xs text-slate-500">One account per email address. Disposable email addresses are not accepted.</p>}</div>
        {mode !== "recover" && <div><label className={labelCls} htmlFor="a-pw">Password</label>
          <div className="relative"><input id="a-pw" type={showPw ? "text" : "password"} maxLength={128} className={inputCls + " pr-11"} value={pw} onChange={e => setPw(e.target.value)} autoComplete={mode === "signup" ? "new-password" : "current-password"} />
            <button type="button" onClick={() => setShowPw(!showPw)} aria-label={showPw ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400">{showPw ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></div>}
        {error && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">{error}</p>}
        {mode === "login" && <p className="text-xs leading-relaxed text-slate-500">Lockout policy demonstration: 3 failed attempts trigger a 5-minute wait, escalating to 10, 20, then 40 minutes. This counter lives only in this form — real enforcement must be server-side.</p>}
        <button onClick={submit} disabled={lockedSecs > 0} className={btnPrimary + " w-full justify-center !py-3"}>{lockedSecs > 0 ? `Wait ${Math.floor(lockedSecs / 60)}m ${lockedSecs % 60}s` : mode === "login" ? "Log in (prototype)" : mode === "signup" ? "Sign up (prototype)" : "Send recovery link"}</button>
        <p className="text-center text-[13px] text-slate-500">By continuing you agree to our{" "}
          <button onClick={() => setLegal("terms")} className="font-bold text-[var(--emerald)] underline">Terms of Use</button>{" "}and{" "}
          <button onClick={() => setLegal("privacy")} className="font-bold text-[var(--emerald)] underline">Privacy Policy</button>.</p>
        <div className="flex justify-between text-sm font-semibold">
          {mode !== "login" && <button onClick={() => { setMode("login"); setError(""); }} className="text-[var(--emerald)]">Log in</button>}
          {mode !== "signup" && <button onClick={() => { setMode("signup"); setError(""); }} className="text-[var(--emerald)]">Sign up</button>}
          {mode !== "recover" && <button onClick={() => { setMode("recover"); setError(""); }} className="text-slate-500">Forgot password?</button>}
        </div>
      </div>}
    </div>
  </Overlay>;
}
