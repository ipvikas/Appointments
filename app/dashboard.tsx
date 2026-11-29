"use client";

import {
  Activity,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  ClipboardList,
  FileText,
  Filter,
  LayoutDashboard,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  MoreHorizontal,
  Phone,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  UsersRound,
  X,
} from "lucide-react";
import Image from "next/image";
import QRCode from "qrcode";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { recommendSlots } from "@/lib/appointments";

type BookingStatus = "Confirmed" | "Awaiting payment" | "Completed" | "Cancelled";
type Appointment = {
  id: string;
  name: string;
  email: string;
  phone: string;
  time: string;
  duration: string;
  kind: string;
  status: BookingStatus;
  initials: string;
  color: string;
  amount: number;
};
type PageKey = "Overview" | "Calendar" | "Patients" | "Payments" | "Records";

const initialAppointments: Appointment[] = [
  { id: "APT-2911-084", name: "Ananya Sharma", email: "ananya@example.com", phone: "+91 98765 43210", time: "15:00", duration: "10 min", kind: "Follow-up visit", status: "Confirmed", initials: "AS", color: "lavender", amount: 800 },
  { id: "APT-2911-085", name: "Rohan Mehta", email: "rohan@example.com", phone: "+91 98765 43211", time: "15:30", duration: "10 min", kind: "General consultation", status: "Confirmed", initials: "RM", color: "peach", amount: 800 },
  { id: "APT-2911-086", name: "Priya Nair", email: "priya@example.com", phone: "+91 98765 43212", time: "16:00", duration: "10 min", kind: "Follow-up visit", status: "Awaiting payment", initials: "PN", color: "mint", amount: 800 },
  { id: "APT-2911-087", name: "Arjun Kapoor", email: "arjun@example.com", phone: "+91 98765 43213", time: "16:30", duration: "10 min", kind: "General consultation", status: "Confirmed", initials: "AK", color: "blue", amount: 800 },
];

const navigation: { name: PageKey; icon: typeof LayoutDashboard }[] = [
  { name: "Overview", icon: LayoutDashboard },
  { name: "Calendar", icon: CalendarDays },
  { name: "Patients", icon: UsersRound },
  { name: "Payments", icon: CircleDollarSign },
  { name: "Records", icon: ClipboardList },
];

const money = (amount: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);

function Avatar({ person, size = "normal" }: { person: Pick<Appointment, "initials" | "color">; size?: "normal" | "large" }) {
  return <span className={`avatar avatar-${person.color} ${size === "large" ? "avatar-large" : ""}`}>{person.initials}</span>;
}

function StatusBadge({ status }: { status: BookingStatus }) {
  return <span className={`status status-${status.toLowerCase().replaceAll(" ", "-")}`}><span />{status}</span>;
}

export default function Home({ demoMode = true }: { demoMode?: boolean }) {
  const [activePage, setActivePage] = useState<PageKey>("Overview");
  const [appointments, setAppointments] = useState(initialAppointments);
  const [search, setSearch] = useState("");
  const [showBooking, setShowBooking] = useState(false);
  const [selectedBooking, setSelectedBooking] = useState<Appointment | null>(null);
  const [toast, setToast] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);

  const visibleAppointments = useMemo(
    () => appointments.filter((appointment) =>
      `${appointment.name} ${appointment.id} ${appointment.status}`.toLowerCase().includes(search.toLowerCase()),
    ),
    [appointments, search],
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function addAppointment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const name = String(formData.get("name")).trim();
    const email = String(formData.get("email")).trim();
    const phone = String(formData.get("phone")).trim();
    const time = String(formData.get("time"));
    if (appointments.some((appointment) => appointment.time === time && appointment.status !== "Cancelled")) {
      setToast("That slot was just taken. Please choose another time.");
      return;
    }
    const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
    const nextId = `APT-2911-${String(88 + appointments.length - initialAppointments.length).padStart(3, "0")}`;
    const newAppointment: Appointment = {
      id: nextId, name, email, phone, time, duration: "10 min", kind: "General consultation",
      status: "Awaiting payment", initials, color: "mint", amount: 800,
    };
    setAppointments((current) => [...current, newAppointment].sort((a, b) => a.time.localeCompare(b.time)));
    setShowBooking(false);
    setToast(`Appointment held for ${name}. Payment is due within 10 minutes.`);
  }

  function confirmPayment(booking: Appointment) {
    setAppointments((current) => current.map((item) => item.id === booking.id ? { ...item, status: "Confirmed" } : item));
    setSelectedBooking(null);
    setToast(`Payment confirmed for ${booking.name}. Confirmation is ready to send.`);
  }

  function cancelBooking(booking: Appointment) {
    setAppointments((current) => current.map((item) => item.id === booking.id ? { ...item, status: "Cancelled" } : item));
    setSelectedBooking(null);
    setToast(`Appointment ${booking.id} cancelled and its slot released.`);
  }

  const currentPageTitle = activePage === "Overview" ? "Your practice, at a glance." : activePage;
  const currentPageSubtitle: Record<PageKey, string> = {
    Overview: "Here’s what’s happening with your practice today.",
    Calendar: "Manage your schedule and appointment availability.",
    Patients: "Your patient directory and visit history.",
    Payments: "Track UPI payments and pending confirmations.",
    Records: "Private consultation notes and follow-ups.",
  };

  return (
    <main className="app-shell">
      <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><Activity size={21} strokeWidth={2.2} /></div>
          <div><span className="brand-name">Manas Hospital</span><span className="brand-label">(Addiction Rehabilitation and Mental Illness Prevention Center)</span></div>
          <button className="icon-button mobile-close" onClick={() => setMenuOpen(false)} aria-label="Close menu"><X size={18} /></button>
        </div>

        <button className="workspace-switch">
          <span className="workspace-avatar">SK</span>
          <span className="workspace-copy"><strong>Dr. Santosh Kumar</strong><small>Personal practice</small></span>
          <ChevronDown size={15} className="muted-icon" />
        </button>

        <div className="nav-caption">WORKSPACE</div>
        <nav className="primary-nav" aria-label="Main navigation">
          {navigation.map(({ name, icon: Icon }) => (
            <button key={name} onClick={() => { setActivePage(name); setMenuOpen(false); }} className={`nav-link ${activePage === name ? "nav-link-active" : ""}`}>
              <Icon size={18} strokeWidth={1.8} /><span>{name}</span>
              {name === "Payments" && appointments.filter((item) => item.status === "Awaiting payment").length > 0 && <span className="nav-count">{appointments.filter((item) => item.status === "Awaiting payment").length}</span>}
            </button>
          ))}
        </nav>

        <div className="nav-caption nav-caption-tools">PREFERENCES</div>
        <nav className="primary-nav" aria-label="Preferences">
          <button className="nav-link" onClick={() => setToast("Practice settings will be available when your account is connected.")}><Settings size={18} strokeWidth={1.8} /><span>Settings</span></button>
          <button className="nav-link" onClick={() => setToast("Your secure help centre is coming soon.")}><MessageCircle size={18} strokeWidth={1.8} /><span>Help & support</span></button>
        </nav>

        <div className="sidebar-bottom">
          <div className="privacy-card"><ShieldCheck size={17} /><div><strong>Demo data only</strong><span>Do not enter patient details</span></div></div>
          <button className="profile-link" onClick={() => setToast("Signed in as Dr. Santosh kumar (demo).")}>
            <span className="doctor-avatar">SK</span><span className="profile-copy"><strong>Dr. Santosh kumar</strong><small>General physician</small></span><MoreHorizontal size={19} className="muted-icon" />
          </button>
        </div>
      </aside>

      {menuOpen && <button className="sidebar-scrim" onClick={() => setMenuOpen(false)} aria-label="Close navigation" />}

      <section className="main-column">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Menu size={20} /></button>
          <div className="breadcrumb"><span>Workspace</span><span className="crumb-slash">/</span><strong>{activePage}</strong></div>
          <div className="topbar-actions">
            <label className="search-box"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search anything..." aria-label="Search patients and appointments" /><kbd>⌘ K</kbd></label>
            <button className="icon-button notification-button" aria-label="Notifications" onClick={() => setToast("You’re all caught up on notifications.")}><Bell size={18} /><i /></button>
            <button className="topbar-avatar" aria-label="Open account menu" onClick={() => setToast("Signed in as Dr. Santosh kumar (demo).")}>SK</button>
          </div>
        </header>

        <div className="page-content">
          {!demoMode && <div className="demo-banner"><ShieldCheck size={15} /><span>Preview only — host schedule and payment actions are not connected to your Supabase records yet.</span></div>}
          <div className="page-heading">
            <div>
              <div className="eyebrow"><span className="eyebrow-dot" /> SUNDAY, NOVEMBER 29, 2026</div>
              <h1>{currentPageTitle}</h1>
              <p>{currentPageSubtitle[activePage]}</p>
            </div>
            <div className="heading-actions">
              <button className="button button-secondary" onClick={() => setToast("Your schedule has been exported.")}><ArrowDownLeft size={16} /> Export</button>
              <button className="button button-primary" onClick={() => setShowBooking(true)}><Plus size={17} /> New appointment</button>
            </div>
          </div>

          {activePage === "Overview" && (
            <section className="hospital-intro" aria-labelledby="hospital-intro-title">
              <div className="hospital-intro-image">
                <Image
                  src="/manas-hospital.svg"
                  alt="Illustration of a welcoming hospital surrounded by greenery"
                  fill
                  priority
                  sizes="(max-width: 680px) 100vw, 40vw"
                />
              </div>
              <div className="hospital-intro-content">
                <span className="hospital-intro-kicker">CARE & RECOVERY IN PATNA</span>
                <h2 id="hospital-intro-title">Manas Hospital</h2>
                <p className="hospital-intro-subtitle">Addiction Rehabilitation and Mental Illness Prevention Center</p>
                <div className="hospital-contact">
                  <MapPin size={17} aria-hidden="true" />
                  <address>Maurya Vihar, Road No-3, Khagaul - Phulwari Sharif Rd, Patna, Bihar 801505</address>
                </div>
                <a className="hospital-contact hospital-phone" href="tel:+918757561000">
                  <Phone size={17} aria-hidden="true" />
                  <span>+91 8757561000</span>
                </a>
                <div className="hospital-intro-actions">
                  <a className="button button-primary" href="https://maps.app.goo.gl/9rttndYEAq1wgUHj6" target="_blank" rel="noreferrer">
                    Get directions <ArrowRight size={15} />
                  </a>
                  <a className="button button-secondary" href="https://www.youtube.com/@ManasHospitalPatna" target="_blank" rel="noreferrer">
                    <ArrowUpRight size={16} /> YouTube
                  </a>
                </div>
              </div>
            </section>
          )}

          {activePage === "Overview" ? (
            <Dashboard appointments={appointments} visibleAppointments={visibleAppointments} onSelect={setSelectedBooking} onNavigate={setActivePage} />
          ) : (
            <WorkspacePage page={activePage} appointments={visibleAppointments} onSelect={setSelectedBooking} onNew={() => setShowBooking(true)} />
          )}

          <footer className="page-footer"><span>© 2026 Manas Hospital</span><span><ShieldCheck size={13} /> Demo only · no patient data</span><span>Built for better care, together.</span></footer>
        </div>
      </section>

      {showBooking && <BookingModal appointments={appointments} onClose={() => setShowBooking(false)} onSubmit={addAppointment} />}
      {selectedBooking && <AppointmentModal appointment={selectedBooking} onClose={() => setSelectedBooking(null)} onConfirm={() => confirmPayment(selectedBooking)} onCancel={() => cancelBooking(selectedBooking)} />}
      {toast && <div role="status" className="toast"><span className="toast-check"><Check size={15} /></span>{toast}<button onClick={() => setToast("")} aria-label="Dismiss"><X size={15} /></button></div>}
    </main>
  );
}

function Dashboard({
  appointments,
  visibleAppointments,
  onSelect,
  onNavigate,
}: {
  appointments: Appointment[];
  visibleAppointments: Appointment[];
  onSelect: (appointment: Appointment) => void;
  onNavigate: (page: PageKey) => void;
}) {
  const todayCount = appointments.filter((item) => item.status !== "Cancelled").length;
  const pendingCount = appointments.filter((item) => item.status === "Awaiting payment").length;
  const nextAppointment = appointments.find((item) => item.status === "Confirmed" || item.status === "Awaiting payment");
  const [recommendedSlot] = recommendSlots([
    { date: "2026-12-01", time: "09:00" },
    { date: "2026-12-06", time: "09:10" },
    { date: "2026-12-06", time: "10:20" },
    { date: "2026-12-09", time: "11:00" },
  ], {
    followUpDate: "2026-12-06",
    followUpDays: 7,
    preferredWeekday: 0,
    preferredTimeOfDay: "morning",
  }, 1);
  const recommendedDate = new Date(`${recommendedSlot.date}T12:00:00Z`);

  return (
    <>
      <section className="stats-grid" aria-label="Practice summary">
        <StatCard icon={<CalendarDays size={18} />} label="Appointments today" value={String(todayCount).padStart(2, "0")} detail={<><span className="trend trend-positive"><ArrowUpRight size={13} /> 12%</span><span>vs. last Sunday</span></>} tone="sage" />
        <StatCard icon={<Clock3 size={18} />} label="Awaiting payment" value={String(pendingCount).padStart(2, "0")} detail={<><span className="detail-emphasis">Needs your attention</span></>} tone="amber" />
        <StatCard icon={<CircleDollarSign size={18} />} label="Collected this week" value={money(12400)} detail={<><span className="trend trend-positive"><ArrowUpRight size={13} /> 8.4%</span><span>vs. last week</span></>} tone="blue" />
        <StatCard icon={<UsersRound size={18} />} label="Returning patients" value="68%" detail={<><span className="detail-emphasis">↑ 4 new this month</span></>} tone="violet" />
      </section>

      <div className="content-grid">
        <section className="panel schedule-panel">
          <div className="panel-heading">
            <div><div className="panel-kicker">YOUR SCHEDULE</div><h2>Today’s appointments <span className="count-pill">{appointments.length}</span></h2></div>
            <button className="text-button" onClick={() => onNavigate("Calendar")}>Full calendar <ArrowRight size={15} /></button>
          </div>
          <div className="schedule-date-row"><button aria-label="Previous day"><ChevronLeft size={17} /></button><strong>Sunday, Nov 29</strong><button aria-label="Next day"><ChevronRight size={17} /></button><span className="today-tag">TODAY</span><button className="filter-button"><Filter size={14} /> Filter</button></div>
          {visibleAppointments.length > 0 ? (
            <div className="appointment-list">
              {visibleAppointments.map((appointment, index) => (
                <button className="appointment-row" key={appointment.id} onClick={() => onSelect(appointment)}>
                  <div className="time-column"><strong>{appointment.time}</strong><span>{appointment.duration}</span></div>
                  <div className={`timeline-line ${index === 0 ? "timeline-first" : ""}`}><i /></div>
                  <Avatar person={appointment} />
                  <div className="appointment-person"><strong>{appointment.name}</strong><span>{appointment.kind} <b>·</b> {appointment.id}</span></div>
                  <div className="appointment-meta"><StatusBadge status={appointment.status} /><span>{money(appointment.amount)}</span></div>
                  <MoreHorizontal size={17} className="row-more" />
                </button>
              ))}
            </div>
          ) : <div className="empty-state"><Search size={20} /><strong>No matching appointments</strong><span>Try a different name or appointment ID.</span></div>}
          <button className="schedule-add" onClick={() => onNavigate("Calendar")}><Plus size={16} /> View availability <span>10-minute slots</span><ArrowRight size={15} /></button>
        </section>

        <div className="right-column">
          <section className="next-card">
            <div className="next-card-top"><span className="next-label"><span /> NEXT UP</span><button className="light-icon-button" aria-label="More next appointment options"><MoreHorizontal size={19} /></button></div>
            {nextAppointment ? (
              <>
                <div className="next-time"><strong>{nextAppointment.time}</strong><span>·</span><span>Today, Nov 29</span></div>
                <div className="next-person"><Avatar person={nextAppointment} size="large" /><div><strong>{nextAppointment.name}</strong><span>{nextAppointment.kind}</span></div></div>
                <div className="next-divider" />
                <div className="next-info-row"><span><Clock3 size={15} /> 10 minutes</span><span><CircleDollarSign size={15} /> {money(nextAppointment.amount)}</span></div>
                <button className="next-detail-button" onClick={() => onSelect(nextAppointment)}>View appointment <ArrowRight size={15} /></button>
              </>
            ) : <div className="next-empty">No upcoming appointments today.</div>}
            <div className="next-decoration decoration-one" /><div className="next-decoration decoration-two" />
          </section>

          <section className="panel availability-card">
            <div className="availability-heading"><div className="availability-icon"><Sparkles size={17} /></div><div><h3>Next available</h3><span>Recommended opening</span></div><button aria-label="More availability options"><MoreHorizontal size={18} /></button></div>
            <button className="available-slot" onClick={() => onNavigate("Calendar")}><span className="available-day"><strong>{recommendedDate.toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" }).toUpperCase()}</strong><b>{recommendedDate.getUTCDate()}</b></span><span className="available-slot-copy"><strong>{new Date(`${recommendedSlot.date}T${recommendedSlot.time}:00Z`).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "UTC" })}</strong><span>10-minute consultation</span></span><ArrowRight size={16} /></button>
            <div className="recommendation"><Sparkles size={13} /> {recommendedSlot.reason}</div>
          </section>

          <section className="reminder-card"><div className="reminder-icon"><Mail size={17} /></div><div><strong>One payment needs review</strong><span>Confirm once you’ve checked your UPI app.</span></div><button onClick={() => onNavigate("Payments")} aria-label="Review payments"><ArrowRight size={16} /></button></section>
        </div>
      </div>

      <section className="bottom-grid">
        <div className="panel activity-panel">
          <div className="panel-heading"><div><div className="panel-kicker">PRACTICE PULSE</div><h2>Visit activity</h2></div><button className="period-button">This week <ChevronDown size={14} /></button></div>
          <div className="chart-area">
            <div className="chart-y-labels"><span>12</span><span>8</span><span>4</span><span>0</span></div>
            <div className="chart-main">
              <div className="chart-grid-line line-1" /><div className="chart-grid-line line-2" /><div className="chart-grid-line line-3" />
              <div className="chart-bars">{[5, 8, 6, 10, 7, 11, 6].map((height, index) => <div className="chart-day" key={index}><div className={`chart-bar ${index === 5 ? "chart-bar-today" : ""}`} style={{ height: `${height * 7}px` }} /><span>{["M", "T", "W", "T", "F", "S", "S"][index]}</span></div>)}</div>
            </div>
          </div>
        </div>
        <div className="panel patient-panel">
          <div className="panel-heading"><div><div className="panel-kicker">PATIENTS</div><h2>Recently seen</h2></div><button className="text-button" onClick={() => onNavigate("Patients")}>View all <ArrowRight size={15} /></button></div>
          {appointments.slice(0, 3).map((person) => <button className="recent-person" key={person.id} onClick={() => onSelect(person)}><Avatar person={person} /><span><strong>{person.name}</strong><small>{person.kind}</small></span><span className="recent-date">Today</span></button>)}
        </div>
      </section>
    </>
  );
}

function StatCard({ icon, label, value, detail, tone }: { icon: React.ReactNode; label: string; value: string; detail: React.ReactNode; tone: string }) {
  return <article className="stat-card"><div className={`stat-icon stat-${tone}`}>{icon}</div><span className="stat-label">{label}</span><strong className="stat-value">{value}</strong><div className="stat-detail">{detail}</div><span className={`stat-spark spark-${tone}`} /></article>;
}

function WorkspacePage({ page, appointments, onSelect, onNew }: { page: PageKey; appointments: Appointment[]; onSelect: (appointment: Appointment) => void; onNew: () => void }) {
  if (page === "Calendar") {
    return <section className="panel workspace-panel"><div className="panel-heading"><div><div className="panel-kicker">SUNDAY · NOVEMBER 29</div><h2>Appointment calendar</h2></div><button className="period-button"><ChevronLeft size={16} /> November 2026 <ChevronRight size={16} /></button></div><div className="calendar-week">{["Mon 23", "Tue 24", "Wed 25", "Thu 26", "Fri 27", "Sat 28", "Sun 29"].map((day, i) => <div className={`calendar-day ${i === 6 ? "calendar-day-selected" : ""}`} key={day}><span>{day.split(" ")[0]}</span><strong>{day.split(" ")[1]}</strong>{i === 6 && <i />}</div>)}</div><div className="calendar-slots"><div className="calendar-time">15:00</div>{appointments.map((item) => <button className={`calendar-event event-${item.color}`} onClick={() => onSelect(item)} key={item.id}><strong>{item.time}</strong><span>{item.name}</span><small>{item.duration} · {item.kind}</small></button>)}<div className="calendar-time">18:00</div><div className="availability-window"><span className="available-dot" /> Open availability · 10-minute slots</div></div><div className="availability-note"><ShieldCheck size={16} /><span>Availability repeats from your weekly template. Date overrides and blocks are managed in settings.</span></div></section>;
  }
  if (page === "Patients") {
    return <section className="panel workspace-panel"><div className="panel-heading"><div><div className="panel-kicker">YOUR PRACTICE</div><h2>Patient directory <span className="count-pill">{appointments.length}</span></h2></div><button className="button button-secondary" onClick={onNew}><Plus size={16} /> Add patient</button></div><div className="table-scroll"><table><thead><tr><th>PATIENT</th><th>CONTACT</th><th>LAST VISIT</th><th>STATUS</th><th /></tr></thead><tbody>{appointments.map((item) => <tr key={item.id} onClick={() => onSelect(item)}><td><span className="table-patient"><Avatar person={item} /><span><strong>{item.name}</strong><small>{item.id}</small></span></span></td><td>{item.phone}<small>{item.email}</small></td><td>Today, {item.time}</td><td><StatusBadge status={item.status} /></td><td><MoreHorizontal size={17} /></td></tr>)}</tbody></table></div></section>;
  }
  if (page === "Payments") {
    const paymentItems = appointments.filter((item) => item.status !== "Cancelled");
    return <section className="panel workspace-panel"><div className="panel-heading"><div><div className="panel-kicker">UPI PAYMENT TRACKER</div><h2>Payments <span className="count-pill">{paymentItems.length}</span></h2></div><span className="secure-caption"><ShieldCheck size={15} /> No payment gateway connected</span></div><div className="table-scroll"><table><thead><tr><th>BOOKING</th><th>AMOUNT</th><th>PAYMENT STATUS</th><th>DATE</th><th /></tr></thead><tbody>{paymentItems.map((item) => <tr key={item.id} onClick={() => onSelect(item)}><td><span className="table-patient"><Avatar person={item} /><span><strong>{item.name}</strong><small>{item.id}</small></span></span></td><td className="amount-cell">{money(item.amount)}</td><td><span className={`payment-status ${item.status === "Awaiting payment" ? "payment-pending" : "payment-paid"}`}><i />{item.status === "Awaiting payment" ? "Awaiting UTR" : "Paid"}</span></td><td>Nov 29, 2026</td><td><button className="row-action" onClick={(event) => { event.stopPropagation(); onSelect(item); }}>{item.status === "Awaiting payment" ? "Review" : "Details"} <ArrowRight size={14} /></button></td></tr>)}</tbody></table></div><div className="payments-note"><CircleDollarSign size={18} /><span>Payments are verified manually against your bank or UPI app. Manas Hospital never collects or stores card details.</span></div></section>;
  }
  return <section className="panel workspace-panel"><div className="panel-heading"><div><div className="panel-kicker">PRIVATE PATIENT FILES</div><h2>Consultation records</h2></div><span className="secure-caption"><ShieldCheck size={15} /> Production access controls not connected</span></div><div className="records-empty"><div className="records-empty-icon"><FileText size={23} /></div><h3>Clinical records stay private</h3><p>Completed visits can include typed notes, follow-up advice, and private attachments. Records are shown here after a visit is marked complete.</p><div className="records-feature"><span><ShieldCheck size={15} /> Access-controlled</span><span><Activity size={15} /> Audit logged</span><span><Clock3 size={15} /> Version history</span></div></div></section>;
}

function BookingModal({ appointments, onClose, onSubmit }: { appointments: Appointment[]; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  const [time, setTime] = useState("");
  const allSlots = Array.from({ length: 18 }, (_, index) => `${String(15 + Math.floor(index / 6)).padStart(2, "0")}:${String((index % 6) * 10).padStart(2, "0")}`);
  const reserved = appointments.filter((item) => item.status !== "Cancelled").map((item) => item.time);
  const availableSlots = allSlots.filter((slot) => !reserved.includes(slot));

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal booking-modal" role="dialog" aria-modal="true" aria-labelledby="booking-title"><div className="modal-header"><div><span className="modal-kicker">NEW BOOKING</span><h2 id="booking-title">Book an appointment</h2><p>Reserve a 10-minute consultation slot.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={19} /></button></div><form onSubmit={onSubmit}><label className="field-label">Patient name<input name="name" required placeholder="e.g. Ananya Sharma" autoFocus /></label><div className="field-pair"><label className="field-label">Email address<input name="email" type="email" required placeholder="name@example.com" /></label><label className="field-label">Phone number<input name="phone" type="tel" required placeholder="+91 98765 43210" /></label></div><label className="field-label">Appointment time<select name="time" required value={time} onChange={(event) => setTime(event.target.value)}><option value="" disabled>Select an available time</option>{availableSlots.map((slot) => <option value={slot} key={slot}>{new Date(`2026-11-29T${slot}:00`).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })} · 10 min</option>)}</select></label><div className="booking-hold-note"><Clock3 size={15} /><span>Slot held for 10 minutes while payment is pending.</span><strong>₹800</strong></div><div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary" disabled={!availableSlots.length}><CalendarDays size={16} /> Reserve appointment</button></div></form></section></div>;
}

function AppointmentModal({ appointment, onClose, onConfirm, onCancel }: { appointment: Appointment; onClose: () => void; onConfirm: () => void; onCancel: () => void }) {
  const [qr, setQr] = useState("");
  const deepLink = `upi://pay?pa=care@upi&pn=Dr.%20Sanjay%20Mehta&am=${appointment.amount}&cu=INR&tn=${encodeURIComponent(appointment.id)}`;
  useEffect(() => { void QRCode.toDataURL(deepLink, { width: 176, margin: 1, color: { dark: "#183b31", light: "#ffffff" } }).then(setQr); }, [deepLink]);
  const whatsapp = `https://wa.me/${appointment.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Hello ${appointment.name}, your appointment with Dr. Santosh kumar is scheduled for Sunday, November 29 at ${appointment.time}. Booking ID: ${appointment.id}.`)}`;

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal detail-modal" role="dialog" aria-modal="true" aria-labelledby="detail-title"><div className="modal-header"><div><span className="modal-kicker">APPOINTMENT DETAILS</span><h2 id="detail-title">{appointment.id}</h2></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={19} /></button></div><div className="detail-patient"><Avatar person={appointment} size="large" /><div><strong>{appointment.name}</strong><span>{appointment.kind}</span></div><StatusBadge status={appointment.status} /></div><div className="detail-information"><div><span>DATE & TIME</span><strong>Sunday, Nov 29 · {appointment.time}</strong></div><div><span>DURATION</span><strong>10 minutes</strong></div><div><span>EMAIL</span><strong>{appointment.email}</strong></div><div><span>PHONE</span><strong>{appointment.phone}</strong></div></div>{appointment.status === "Awaiting payment" && <div className="qr-card"><div className="qr-copy"><span>UPI PAYMENT</span><strong>{money(appointment.amount)}</strong><small>Scan to pay · Ref {appointment.id}</small><a className="upi-link" href={deepLink}>Pay with UPI app <ArrowUpRight size={14} /></a></div>{qr ? <Image src={qr} alt={`UPI payment QR for ${appointment.id}`} width={112} height={112} unoptimized /> : <div className="qr-placeholder" />}</div>}<div className="detail-actions"><a className="button button-whatsapp" href={whatsapp} target="_blank" rel="noreferrer"><MessageCircle size={16} /> WhatsApp confirmation</a>{appointment.status === "Awaiting payment" && <button className="button button-primary" onClick={onConfirm}><Check size={16} /> Confirm payment</button>}{appointment.status !== "Cancelled" && <button className="button button-danger" onClick={onCancel}><X size={16} /> Cancel booking</button>}</div><p className="modal-footnote"><ShieldCheck size={14} /> Payment confirmation should only be recorded after checking your UPI app.</p></section></div>;
}
