import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowRight, ArrowUpRight, Check, CheckCheck,
  ChevronDown, ChevronRight, CircleHelp, Compass, Hotel, Inbox,
  LayoutDashboard, MapPin, MessageCircle, Mountain, RefreshCw,
  Settings2, ShieldCheck, Sparkles, Waves, X, LockKeyhole, Phone, ExternalLink,
} from 'lucide-react';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-serif-display/400.css';
import './styles.css';

const money = value => value == null ? 'Quote on request' : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value);
const typeLabel = type => ({ hotel: 'Hotel', houseboat: 'Houseboat', travel: 'Travel agency', travel_agent: 'Travel agency' }[type] || type);
const typeIcon = type => /houseboat/i.test(type) ? Waves : /travel/i.test(type) ? Compass : /enquir/i.test(type) ? MessageCircle : Hotel;
const formattedDate = value => value ? new Date(value + (value.length === 10 ? 'T12:00:00' : '')).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—';

function Logo({ compact = false }) {
  return <div className={`logo ${compact ? 'compact-logo' : ''}`}><span className="logo-mark"><Mountain size={25} strokeWidth={1.8} /></span>{!compact && <><span className="wordmark">vaadi<span className="wordmark-dot">.</span></span><span className="logo-divider" /><span className="logo-caption">a warmer<br />welcome</span></>}</div>;
}

function ValleyIllustration() {
  return <svg className="valley-illustration" viewBox="0 0 360 180" fill="none" aria-hidden="true">
    <circle cx="292" cy="45" r="22" fill="#dbae71" opacity=".95" />
    <path d="m-20 139 71-89 42 49 47-71 53 78 31-40 67 73 49-43 48 63" fill="#557960" />
    <path d="m90 100 50-72 34 50-30-12-12 13-11-9zM29 78l22-28 25 30-21-10-11 8z" fill="#d7dfc8" opacity=".9" />
    <path d="m-25 154 87-61 52 43 66-45 63 44 49-34 76 58" fill="#3c624e" />
    <path d="M0 143h360v37H0z" fill="#294d3e" />
    <path d="m85 148 91-2 15-4h62l15 6-10 10H103z" fill="#cba87b" />
    <path d="M133 129h92v17h-92z" fill="#d9c3a2" /><path d="m123 130 16-11h81l15 11z" fill="#ad7857" />
    <path d="M143 133h13v10h-13zm24 0h13v10h-13zm24 0h13v10h-13z" fill="#42644e" />
    <path d="M43 164h51m48 8h80m26-10h45m-237 12h31m185-22h31" stroke="#96aa8d" strokeWidth="1" opacity=".6" strokeLinecap="round" />
    <path d="M31 148v-48m-11 38 11-21 11 21M22 125l9-20 9 20m-9-12V96M321 146V92m-13 44 13-27 13 27m-25-15 12-25 12 25" stroke="#183b2e" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

function App() {
  const [businesses, setBusinesses] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [view, setView] = useState('overview');
  const [messages, setMessages] = useState([]);
  const [sessionId, setSessionId] = useState(null);
  const [quickReplies, setQuickReplies] = useState([]);
  const [stage, setStage] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [bookings, setBookings] = useState([]);
  const [bookingsError, setBookingsError] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [health, setHealth] = useState(null);
  const [adminToken, setAdminToken] = useState(() => sessionStorage.getItem('vaadi-admin-token') || '');
  const [tokenDraft, setTokenDraft] = useState(adminToken);
  const [bookingNotice, setBookingNotice] = useState(false);
  const chatBody = useRef(null);
  const requestVersion = useRef(0);
  const inputRef = useRef(null);
  const active = businesses.find(b => b.id === activeId);
  const ActiveIcon = active ? typeIcon(active.type) : Hotel;
  const sunrise = health?.profile === 'sunriseai';

  async function request(path, options = {}) {
    const result = await fetch(path, { ...options, headers: { 'Content-Type': 'application/json', ...(options.admin && adminToken ? { Authorization: `Bearer ${adminToken}` } : {}), ...options.headers } });
    const data = await result.json().catch(() => ({}));
    if (!result.ok) {
      const err = new Error(data.error || `Request failed (${result.status}). Please try again.`);
      err.status = result.status;
      throw err;
    }
    return data;
  }

  async function loadBookings() {
    try {
      const data = await request('/api/bookings', { admin: true });
      setBookings(data.bookings || []); setBookingsError('');
    } catch (e) { setBookingsError(e.status === 401 ? 'Enter your workspace admin token to view enquiries.' : 'We couldn’t load enquiries. Please try refreshing.'); }
  }

  useEffect(() => {
    let cancelled = false;
    Promise.all([request('/api/businesses'), request('/api/health')]).then(([data, status]) => {
      if (cancelled) return;
      setBusinesses(data.businesses || []); setActiveId(data.businesses?.[0]?.id); setHealth(status);
    }).catch(e => { if (!cancelled) setError(e.message); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (health?.profile !== 'sunriseai') return;
    document.title = 'SunriseAI — WhatsApp enquiry desk';
    document.querySelector('meta[name="description"]')?.setAttribute('content', 'SunriseAI answers WhatsApp enquiries, shares the published desk price, and books a free 30-minute call.');
  }, [health]);

  useEffect(() => { loadBookings(); }, [adminToken]);
  useEffect(() => { if (activeId) startConversation(); }, [activeId]);
  useEffect(() => { if (chatBody.current) chatBody.current.scrollTop = chatBody.current.scrollHeight; }, [messages, sending]);
  useEffect(() => {
    if (!modal) return;
    const previousFocus = document.activeElement;
    const dialog = document.querySelector('[role="dialog"]');
    dialog?.querySelector('button')?.focus();
    const onKey = e => {
      if (e.key === 'Escape') setModal(null);
      if (e.key === 'Tab' && dialog) {
        const focusable = [...dialog.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled)')];
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = previousOverflow; previousFocus?.focus(); };
  }, [modal]);

  async function startConversation(reset = false) {
    const previousSessionId = sessionId;
    const version = ++requestVersion.current;
    setMessages([]); setSessionId(null); setQuickReplies([]); setMessage(''); setError(''); setBookingNotice(false); setSending(true);
    try {
      const result = await request('/api/chat', { method: 'POST', body: JSON.stringify({ businessId: activeId, ...(reset && previousSessionId ? { sessionId: previousSessionId, message: 'reset' } : { message: '' }) }) });
      if (version !== requestVersion.current) return;
      setSessionId(result.sessionId); setMessages((result.messages || []).map(item => ({ ...item, role: 'assistant' }))); setQuickReplies(result.quickReplies || []); setStage(result.stage || '');
    } catch (e) { if (version === requestVersion.current) setError(e.message); }
    finally { if (version === requestVersion.current) setSending(false); }
  }

  async function sendMessage(text = message) {
    text = text.trim();
    if (!text || sending || !activeId) return;
    const version = requestVersion.current;
    setMessages(previous => [...previous, { role: 'user', text }]); setMessage(''); setQuickReplies([]); setSending(true); setError('');
    try {
      const result = await request('/api/chat', { method: 'POST', body: JSON.stringify({ businessId: activeId, sessionId, message: text }) });
      if (version !== requestVersion.current) return;
      setSessionId(result.sessionId); setMessages(previous => [...previous, ...(result.messages || []).map(item => ({ ...item, role: 'assistant' }))]); setQuickReplies(result.quickReplies || []); setStage(result.stage || '');
      if (result.booking) { setBookingNotice(true); await loadBookings(); }
    } catch (e) { if (version === requestVersion.current) setError(e.message); }
    finally { if (version === requestVersion.current) setSending(false); }
  }

  function saveToken(e) {
    e.preventDefault(); sessionStorage.setItem('vaadi-admin-token', tokenDraft.trim()); setAdminToken(tokenDraft.trim()); setModal(null);
  }

  const dateStage = /start.?date|end.?date|check.?in|check.?out/i.test(stage);
  const selectedBookings = bookings.filter(b => !activeId || b.businessId === activeId);
  const dateToday = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand-link" href="#" onClick={e => { e.preventDefault(); setView('overview'); }} aria-label="Vaadi overview"><Logo /></a>
      <div className="workspace-label">YOUR WORKSPACE <span className="tiny-pill">{sunrise ? 'DESK' : 'DEMO'}</span></div>
      <nav className="main-nav" aria-label="Main navigation">
        <button className={view === 'overview' ? 'nav-item active' : 'nav-item'} onClick={() => setView('overview')}><LayoutDashboard size={18} /> Overview <span className="nav-active-dot" /></button>
        <button className={view === 'enquiries' ? 'nav-item active' : 'nav-item'} onClick={() => { setView('enquiries'); loadBookings(); }}><Inbox size={18} /> Booking enquiries {bookings.length > 0 && <span className="nav-count">{bookings.length}</span>}</button>
        <button className="nav-item" onClick={() => setModal('setup')}><MessageCircle size={18} /> WhatsApp setup <ArrowUpRight className="nav-arrow" size={14} /></button>
        <button className="nav-item" onClick={() => setModal('settings')}><Settings2 size={18} /> Workspace settings</button>
      </nav>
      <div className="sidebar-bottom">
        <div className="valley-note"><span className="valley-note-icon"><Mountain size={24} /></span><h3>{sunrise ? 'A calmer front desk.' : 'Made for the valley.'}</h3><p>{sunrise ? <>Questions answered.<br />A call when it helps.</> : <>Local hospitality.<br />A little more connected.</>}</p><div className="valley-note-line" /></div>
        <button className="help-link" onClick={() => setModal('help')}><CircleHelp size={17} /> A little help <ArrowUpRight size={14} /></button>
        <div className="workspace-user"><span className="user-avatar">K</span><span><strong>{sunrise ? 'SunriseAI' : 'Kashmir workspace'}</strong><small>{sunrise ? 'SunriseAI enquiry desk' : 'Lovelyresorts & samples'}</small></span><ChevronDown size={15} /></div>
      </div>
    </aside>

    <div className="main-shell">
      <header className="topbar"><div className="mobile-logo"><Logo /></div><div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14} /><strong>{view === 'overview' ? 'Overview' : 'Booking enquiries'}</strong></div><div className="topbar-right"><span className="today-label">{dateToday}</span><span className="sample-status"><span /> {sunrise ? 'Enquiry desk' : 'Demo workspace'}</span><button className="icon-button settings-top" aria-label="Workspace settings" onClick={() => setModal('settings')}><Settings2 size={18} /></button></div></header>
      <main>
        <nav className="mobile-nav" aria-label="Mobile navigation"><button className={view === 'overview' ? 'selected' : ''} onClick={() => setView('overview')}>Overview</button><button className={view === 'enquiries' ? 'selected' : ''} onClick={() => setView('enquiries')}>Enquiries</button><button onClick={() => setModal('setup')}>WhatsApp setup</button></nav>
        {view === 'overview' ? <>
          <section className="welcome-section">
            <div className="welcome-copy"><div className="eyebrow"><span className="eyebrow-line" /> {sunrise ? 'ENQUIRIES, WITHOUT THE WAIT' : 'HOSPITALITY, WITHOUT THE HOLD MUSIC'}</div><h1>{sunrise ? <>A clear answer.<br /><span>Then a real person.</span></> : <>A warm welcome.<br /><span>Before they arrive.</span></>}</h1><p>{sunrise ? <>The SunriseAI enquiry desk. Choose a service, describe the need, and book a free 30-minute call.</> : <>A booking assistant for Lovelyresorts. From Pahalgam<br className="desktop-break" /> to Daksum, make every first hello feel like home.</>}</p><button className="button button-primary" onClick={() => setModal('setup')}><MessageCircle size={17} /> Connect WhatsApp <ArrowUpRight size={16} /></button></div>
            <div className="welcome-art"><span className="art-location"><MapPin size={12} /> {sunrise ? 'SUNRISEAI ENQUIRY DESK' : 'PAHALGAM & DAKSUM, KASHMIR'}</span><h2>{sunrise ? <>Tell us the work.<br />We’ll take it from there.</> : <>Every great stay<br />starts with a hello.</>}</h2><ValleyIllustration /><span className="art-caption">{sunrise ? 'A practical first reply. Then a person.' : 'A little Kashmiri warmth. Always on.'}</span></div>
          </section>

          <section className="business-section" aria-labelledby="business-heading"><div className="section-heading"><div><h2 id="business-heading">{sunrise ? 'One desk. The services SunriseAI actually offers.' : 'One valley. So many ways to welcome.'}</h2><p>{sunrise ? 'The menu matches the WhatsApp enquiry flow.' : 'Start with Lovelyresorts, or explore a sample business.'}</p></div><span className="outline-label">{sunrise ? 'SUNRISEAI' : 'YOUR BUSINESS + 2 EXAMPLES'}</span></div>
            <div className="business-grid">{loading ? [0, 1, 2].map(n => <div className="business-card skeleton-card" key={n}><span className="skeleton" /><span className="skeleton" /></div>) : businesses.map((business, i) => { const Icon = typeIcon(business.type); return <button key={business.id} className={`business-card business-card-${i} ${activeId === business.id ? 'selected' : ''}`} onClick={() => { if (activeId !== business.id) setActiveId(business.id); }} aria-pressed={activeId === business.id}><span className="business-icon"><Icon size={22} strokeWidth={1.7} /></span><span className="business-info"><span className="business-type">{typeLabel(business.type)}{business.sample === false ? ' · Yours' : ' · Sample'}</span><strong>{business.name}</strong><span className="business-location"><MapPin size={11} />{business.location}</span></span><span className="selection-circle">{activeId === business.id && <Check size={12} strokeWidth={3} />}</span></button>; })}</div>
          </section>

          <section className="playground-layout">
            <div className="chat-section"><div className="section-heading playground-heading"><div><h2>{sunrise ? 'Try the enquiry desk.' : 'Meet your new front desk.'}</h2><p>{sunrise ? 'Choose a service and save a practice enquiry.' : 'Try a conversation. Watch a booking enquiry take shape.'}</p></div><span className="live-demo"><span /> {sunrise ? 'GUIDED MENU' : 'INTERACTIVE DEMO'}</span></div>
              <div className="chat-card"><div className="chat-header"><span className="chat-business-avatar"><ActiveIcon size={23} strokeWidth={1.6} /></span><div><h3>{active?.name || 'Your booking assistant'}</h3><span><span className="chat-status-dot" /> {sunrise ? (health?.aiConfigured ? 'Enquiry desk · AI answers on' : 'Enquiry desk') : (health?.aiConfigured ? 'AI-assisted booking demo' : 'Booking assistant · Demo')}</span></div><button className="chat-reset icon-button" onClick={() => startConversation(true)} disabled={sending || !activeId} aria-label="Start a new conversation" title="Start a new conversation"><RefreshCw size={16} /></button></div>
                <div className="chat-body" ref={chatBody} role="log" aria-live="polite" aria-label="Conversation"><div className="chat-day"><span>TODAY</span></div><div className="chat-privacy"><ShieldCheck size={12} /> {sunrise ? 'Practice chat. Nothing is paid or confirmed here.' : 'Demo preview. Please use test contact details.'}</div>{messages.map((item, index) => <div className={`message-row ${item.role}`} key={index}>{item.role === 'assistant' && <span className="message-avatar"><Mountain size={15} /></span>}<div className="message-bubble"><div className="message-text">{item.text}</div><span className="message-meta">{item.role === 'assistant' ? (sunrise ? 'SunriseAI desk' : 'Vaadi assistant') : <CheckCheck size={13} />}</span></div></div>)}{sending && <div className="message-row assistant"><span className="message-avatar"><Mountain size={15} /></span><div className="message-bubble typing" aria-label="Assistant is typing"><span /><span /><span /></div></div>}{bookingNotice && <div className="booking-success"><Check size={14} /><span>{sunrise ? 'Enquiry saved. Masroof can follow up from here.' : 'Enquiry saved. The business will confirm availability.'}</span></div>}</div>
                {error && <div className="chat-error" role="alert">{error} <button onClick={() => sessionId ? inputRef.current?.focus() : startConversation()}>{sessionId ? 'Try again' : 'Reconnect'}</button></div>}
                {quickReplies.length > 0 && <div className="quick-replies">{quickReplies.map(reply => <button key={reply} onClick={() => sendMessage(reply)} disabled={sending}>{reply}<ArrowUpRight size={12} /></button>)}</div>}
                <form className="chat-input-form" onSubmit={e => { e.preventDefault(); sendMessage(); }}><input ref={inputRef} aria-label="Message your booking assistant" type={dateStage ? 'date' : /phone/.test(stage) ? 'tel' : 'text'} value={message} onChange={e => setMessage(e.target.value)} placeholder={dateStage ? 'Choose a date' : sunrise ? 'Choose a service, or say Talk to Masroof…' : 'Ask about a stay, a shikara ride, anything…'} disabled={sending || !activeId} /><button type="submit" className="send-button" disabled={!message.trim() || sending || !activeId} aria-label="Send message"><ArrowRight size={20} /></button></form><div className="chat-footnote"><span><LockKeyhole size={10} /> {sunrise ? 'No payment is taken in this chat' : 'Demo only · no payments or confirmed reservations'}</span><span>Powered by <strong>{sunrise ? 'SunriseAI' : 'vaadi.'}</strong></span></div>
              </div>
            </div>

            <aside className="details-column"><div className="assistant-details"><div className="card-kicker"><Sparkles size={15} /><span>YOUR ASSISTANT KNOWS</span></div><h3>All the little details.<br /><em>Already taken care of.</em></h3><p className="details-description">{active?.description || 'Select a business to explore what your assistant can do.'}</p><div className="offerings-list">{active?.offerings?.slice(0, sunrise ? 6 : 3).map(offering => <div className="offering" key={offering.id}><span className="offering-check"><Check size={12} /></span><div><strong>{offering.name}</strong><span>{offering.priceLabel || money(offering.price)} {offering.price != null && !offering.priceLabel && <small>/ {offering.unit}</small>}</span></div></div>)}</div><div className="sample-pricing"><span className="small-dot" /> {sunrise ? 'Published WhatsApp package, or a custom quote' : active?.sample === false ? 'Ask Lovelyresorts for rates & availability' : 'Example prices · availability to be confirmed'}</div><div className="details-bottom"><span><MapPin size={13} /> {active?.location || 'Kashmir'}</span><span className="details-tag">{active?.sample === false ? 'Your business' : 'Sample profile'}</span></div>{active?.contactPhone && <a className="business-contact" href={`tel:${active.contactPhone}`}><Phone size={12} /><span>{active.contactPhone === '+919596327355' ? '+91 95963 27355' : active.contactPhone}</span><ArrowUpRight size={12} /></a>}</div>
              <div className="enquiries-mini"><div className="mini-card-heading"><h3>New enquiries</h3><span>{selectedBookings.length}</span></div>{bookingsError ? <div className="small-empty"><LockKeyhole size={20} /><p>{bookingsError}</p><button className="text-button" onClick={() => setModal('settings')}>Workspace settings <ArrowRight size={13} /></button></div> : selectedBookings.length ? <><div className="mini-bookings">{selectedBookings.slice(0, 2).map(booking => <button key={booking.id} className="mini-booking" onClick={() => setView('enquiries')}><span className="booking-avatar">{booking.customerName?.[0]?.toUpperCase() || 'G'}</span><span><strong>{booking.customerName}</strong><small>{sunrise ? `${booking.offeringName}${booking.location ? ` · ${booking.location}` : ''}` : `${booking.offeringName} · ${formattedDate(booking.startDate)}`}</small></span><ChevronRight size={15} /></button>)}</div><button className="text-button" onClick={() => setView('enquiries')}>View all enquiries <ArrowRight size={13} /></button></> : <div className="small-empty"><span className="empty-icon"><Inbox size={22} strokeWidth={1.4} /></span><strong>Your next guest starts here.</strong><p>Complete a booking in the demo<br />and their enquiry will appear here.</p></div>}</div>
            </aside>
          </section>
          <div className="bottom-note"><span><Mountain size={14} /> {sunrise ? 'SunriseAI enquiry desk. The menu works without an AI key.' : 'Thoughtfully built for Kashmir’s hospitality.'}</span><button onClick={() => setModal('help')}>How does it work? <ArrowUpRight size={13} /></button></div>
        </> : <section className="enquiries-page"><div className="page-heading"><div className="eyebrow"><span className="eyebrow-line" /> FROM CONVERSATION TO CONNECTION</div><h1>{sunrise ? <>A lead’s next step.<br /><span>Starts right here.</span></> : <>A guest’s next chapter.<br /><span>Starts right here.</span></>}</h1><p>{sunrise ? 'Enquiries from the desk, ready for Masroof to follow up.' : 'Booking enquiries from your assistant, ready for a personal follow-up.'}</p><div className="enquiries-actions"><span className="outline-label">{bookings.length} {bookings.length === 1 ? 'ENQUIRY' : 'ENQUIRIES'}</span><button className="button button-secondary" onClick={loadBookings}><RefreshCw size={14} /> Refresh enquiries</button></div></div><div className="enquiries-table-card">{bookingsError ? <div className="large-empty"><LockKeyhole size={30} /><h2>Keep guest details private.</h2><p>{bookingsError}</p><button className="button button-primary" onClick={() => setModal('settings')}>Open workspace settings <ArrowRight size={16} /></button></div> : bookings.length === 0 ? <div className="large-empty"><span className="large-empty-icon"><Inbox size={35} strokeWidth={1.4} /></span><h2>{sunrise ? 'No enquiries yet.' : 'A little quiet, for now.'}</h2><p>{sunrise ? 'Try the desk on the overview. A saved enquiry or a handover shows up here.' : <>Try a booking in the assistant demo. Once a guest shares their<br className="desktop-break" /> details, you’ll find their enquiry here.</>}</p><button className="button button-primary" onClick={() => setView('overview')}>{sunrise ? 'Try the enquiry desk' : 'Try the assistant'} <ArrowRight size={16} /></button></div> : <><div className="table-heading"><h2>{sunrise ? 'All enquiries' : 'All booking enquiries'}</h2><span>{sunrise ? 'Saved for a personal follow-up' : 'Enquiries require business confirmation'}</span></div><div className="table-scroll"><table><thead><tr><th>{sunrise ? 'Lead & contact' : 'Guest & contact'}</th><th>{sunrise ? 'Service & business' : 'Business & service'}</th>{sunrise ? <th>What they need</th> : <><th>Dates</th><th>Guests</th></>}<th>Source</th><th>Status</th></tr></thead><tbody>{bookings.map(booking => <tr key={booking.id}><td><strong>{booking.customerName}</strong><span>{booking.phone}</span></td><td><strong>{booking.businessName}</strong><span>{booking.offeringName}{booking.location ? ` · ${booking.location}` : ''}</span></td>{sunrise ? <td><span className="enquiry-need">{booking.need || booking.notes || '—'}</span></td> : <><td><strong>{formattedDate(booking.startDate)}{booking.endDate ? ` – ${formattedDate(booking.endDate)}` : ''}</strong><span>{new Date(booking.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}</span></td><td>{booking.guests}</td></>}<td><span className="source-pill">{booking.source === 'whatsapp' ? <MessageCircle size={12} /> : <LayoutDashboard size={12} />}{booking.source === 'whatsapp' ? 'WhatsApp' : 'Web demo'}</span></td><td><span className="enquiry-status"><span /> {booking.status === 'handover' ? 'Handover' : 'New enquiry'}</span></td></tr>)}</tbody></table></div></>}</div><p className="enquiry-disclaimer"><ShieldCheck size={13} /> {sunrise ? 'Follow up with the lead directly. An enquiry here is not a confirmed project.' : 'Contact guests directly to confirm availability and final prices. An enquiry is not a confirmed booking.'}</p></section>}
      </main>
    </div>

    {modal && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setModal(null); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button className="modal-close icon-button" aria-label="Close dialog" onClick={() => setModal(null)}><X size={20} /></button>{modal === 'setup' ? <><span className="modal-icon"><MessageCircle size={27} /></span><div className="eyebrow">THE NEXT STEP</div><h2 id="modal-title">Meet your guests<br /><em>where they already are.</em></h2><p>Connect the WhatsApp Business Cloud API to turn this assistant into your business’s first hello.</p><div className={`connection-status ${health?.whatsappConfigured ? 'configured' : ''}`}><span />{health?.whatsappConfigured ? 'Server credentials configured — verify your Meta connection' : 'Demo mode — WhatsApp is not connected'}</div><ol className="setup-steps"><li><span>01</span><div><strong>Set up your business number</strong><p>Create a Meta app, add WhatsApp, and register your business phone number.</p></div></li><li><span>02</span><div><strong>Add your credentials securely</strong><p>Set the WhatsApp access token, phone number ID, app secret, and verification token in the server environment. See the repository README for exact variable names.</p></div></li><li><span>03</span><div><strong>Subscribe your webhook</strong><p>Use your public HTTPS server URL followed by <code>/api/whatsapp/webhook</code>. Subscribe to message events and test with your number.</p></div></li></ol><div className="modal-note"><ShieldCheck size={16} /><p>Never paste access tokens into chat. Real bookings still need availability confirmation from your business.</p></div><a className="button button-primary full-width" href="https://developers.facebook.com/docs/whatsapp/cloud-api/get-started" target="_blank" rel="noreferrer">Open Meta’s setup guide <ExternalLink size={15} /></a></> : modal === 'settings' ? <><span className="modal-icon"><Settings2 size={26} /></span><div className="eyebrow">YOUR WORKSPACE</div><h2 id="modal-title">A few practical details.</h2><p>{sunrise ? 'This workspace is the SunriseAI enquiry desk. Prices the bot may say are in the server profile. Nothing here is a confirmed project.' : 'Lovelyresorts is configured with your business details. The other two businesses are examples. Service rates and availability are confirmed by your team.'}</p><div className="settings-summary"><div><span>Assistant</span><strong>{health?.aiConfigured ? 'AI-assisted' : 'Guided booking flow'}</strong></div><div><span>WhatsApp</span><strong>{health?.whatsappConfigured ? 'Credentials configured' : 'Not connected'}</strong></div><div><span>Business profiles</span><strong>{sunrise ? 'SunriseAI enquiry desk' : 'Lovelyresorts + 2 examples'}</strong></div></div><form onSubmit={saveToken} className="token-form"><label htmlFor="admin-token">Workspace admin token</label><p>Required when the server protects guest enquiries. Stored in this browser tab only.</p><input id="admin-token" type="password" autoComplete="off" value={tokenDraft} onChange={e => setTokenDraft(e.target.value)} placeholder="Enter your server’s admin token" /><button type="submit" className="button button-primary full-width">Save workspace access <ArrowRight size={16} /></button></form><p className="settings-footnote">To personalise your business or connect AI, follow the configuration instructions in the repository README.</p></> : <><span className="modal-icon"><Mountain size={28} /></span><div className="eyebrow">A LITTLE HELP</div><h2 id="modal-title">A first hello.<br /><em>A smoother booking.</em></h2><p>Vaadi captures the details your team needs, so you can spend less time answering the same questions and more time welcoming guests.</p><ol className="setup-steps"><li><span>01</span><div><strong>Choose your business</strong><p>Start with Lovelyresorts in Pahalgam and Daksum, or explore the sample houseboat and travel agency. Lovelyresorts rates are available on request.</p></div></li><li><span>02</span><div><strong>Have a conversation</strong><p>Ask a question or start a booking. Share dates, guest count, and test contact details when prompted.</p></div></li><li><span>03</span><div><strong>Follow up with a human touch</strong><p>Find the completed enquiry in Booking enquiries. Your team confirms availability, prices, and the reservation directly.</p></div></li></ol><button className="button button-primary full-width" onClick={() => { setModal(null); setView('overview'); }}>Let’s try it <ArrowRight size={16} /></button></>}</section></div>}
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
