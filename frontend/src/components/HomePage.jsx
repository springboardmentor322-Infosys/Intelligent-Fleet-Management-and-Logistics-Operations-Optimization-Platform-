import React, { useEffect, useRef, useState } from 'react';
import Tilt3DCard from './Tilt3DCard';

const FEATURES = [
  {
    tone: 'emerald',
    title: 'Vehicle Management',
    desc: 'Register, monitor, and manage your entire commercial fleet from one unified registry.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M1 3h15v13H1z" />
        <path d="M16 8h4l3 3v5h-7V8z" />
        <circle cx="5.5" cy="18.5" r="2.5" />
        <circle cx="18.5" cy="18.5" r="2.5" />
      </svg>
    )
  },
  {
    tone: 'cyan',
    title: 'Driver Management',
    desc: 'Verify licenses, manage duty status, assign trips, and track driver safety scores.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    )
  },
  {
    tone: 'indigo',
    title: 'Real-Time Tracking',
    desc: 'Stream hardware GPS telemetry over WebSockets with live map markers and dynamic ETAs.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 21s-7-6.2-7-11.5a7 7 0 1 1 14 0C19 14.8 12 21 12 21z" />
        <circle cx="12" cy="9.5" r="2.5" />
      </svg>
    )
  },
  {
    tone: 'amber',
    title: 'Route Optimization',
    desc: 'Compare fastest, shortest, fuel-efficient, and traffic-aware corridors in seconds.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="6" cy="19" r="3" />
        <path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15" />
        <circle cx="18" cy="5" r="3" />
      </svg>
    )
  },
  {
    tone: 'rose',
    title: 'Maintenance Management',
    desc: 'Schedule preventive servicing, log inspections, and receive automated health alerts.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
      </svg>
    )
  },
  {
    tone: 'teal',
    title: 'Analytics & Reports',
    desc: 'Monitor fuel efficiency, on-time SLAs, and export executive PDF & Excel reports.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 3v18h18" />
        <path d="M18 17V9" />
        <path d="M13 17V5" />
        <path d="M8 17v-3" />
      </svg>
    )
  }
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Manage Fleet',
    tone: 'emerald',
    desc: 'Register vehicles, onboard drivers, and verify compliance documents.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="7" width="20" height="14" rx="2" />
        <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
      </svg>
    )
  },
  {
    step: '02',
    title: 'Plan Routes',
    tone: 'cyan',
    desc: 'Compute traffic-aware corridors and prevent scheduling conflicts.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
        <line x1="9" y1="3" x2="9" y2="18" />
        <line x1="15" y1="6" x2="15" y2="21" />
      </svg>
    )
  },
  {
    step: '03',
    title: 'Track in Real Time',
    tone: 'indigo',
    desc: 'Stream live GPS coordinates, speeds, and shipment milestones.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="2" />
        <path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14" />
      </svg>
    )
  },
  {
    step: '04',
    title: 'Analyze & Improve',
    tone: 'amber',
    desc: 'Review fuel & SLA dashboards to cut operational costs by up to 30%.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
      </svg>
    )
  }
];

const METRICS = [
  { target: 500, suffix: '+', label: 'Vehicles Managed' },
  { target: 200, suffix: '+', label: 'Active Drivers' },
  { target: 1000, suffix: '+', label: 'Shipments Delivered' },
  { target: 30, suffix: '%', label: 'Lower Operational Costs' }
];

const PERF_ITEMS = [
  { key: 'ontime', label: 'On Time', pct: 78, color: '#10b981', dotClass: 'emerald' },
  { key: 'delayed', label: 'Delayed', pct: 12, color: '#f59e0b', dotClass: 'amber' },
  { key: 'transit', label: 'In Transit', pct: 10, color: '#06b6d4', dotClass: 'cyan' }
];

function AnimatedCounter({ target, suffix, active }) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (!active) return;
    let rafId;
    const duration = 1200;
    const start = performance.now();

    const tick = (now) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(eased * target));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [active, target]);

  return (
    <b>
      {value.toLocaleString()}
      {suffix}
    </b>
  );
}

export default function HomePage({ onOpenAuth }) {
  const [scrolled, setScrolled] = useState(false);
  const [activePerf, setActivePerf] = useState('ontime');
  const [metricsVisible, setMetricsVisible] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const metricsRef = useRef(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const revealEls = document.querySelectorAll('[data-reveal]');
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.14 }
    );

    revealEls.forEach((el) => observer.observe(el));

    let metricsObserver;
    if (metricsRef.current) {
      metricsObserver = new IntersectionObserver(
        (entries) => {
          if (entries[0]?.isIntersecting) {
            setMetricsVisible(true);
            metricsObserver.disconnect();
          }
        },
        { threshold: 0.25 }
      );
      metricsObserver.observe(metricsRef.current);
    }

    return () => {
      observer.disconnect();
      metricsObserver?.disconnect();
    };
  }, []);

  const scrollTo = (id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const selectedPerfItem = PERF_ITEMS.find((p) => p.key === activePerf) || PERF_ITEMS[0];

  return (
    <div className="home-landing">
      {/* Top Hero + Sticky Glass Navbar */}
      <div className="home-hero-wrap" id="home-top">
        <div className="home-hero-grid-bg" aria-hidden="true" />
        <div className="home-hero-orb orb-1" aria-hidden="true" />
        <div className="home-hero-orb orb-2" aria-hidden="true" />

        <header className={`home-navbar ${scrolled ? 'is-scrolled' : ''}`}>
          <a
            href="#home-top"
            className="home-brand"
            onClick={(e) => {
              e.preventDefault();
              scrollTo('home-top');
            }}
          >
            <span className="home-brand-icon">
              <img src="/fleetflow-truck-mark.png" alt="FleetFlow Logo" />
            </span>
            <span className="home-brand-text">
              Fleet<b>Flow</b>
            </span>
          </a>

          <nav className="home-nav-links" aria-label="Landing navigation">
            <a href="#home-top" onClick={(e) => { e.preventDefault(); scrollTo('home-top'); }}>
              Home
            </a>
            <a href="#home-features" onClick={(e) => { e.preventDefault(); scrollTo('home-features'); }}>
              Features
            </a>
            <a href="#home-solutions" onClick={(e) => { e.preventDefault(); scrollTo('home-solutions'); }}>
              Solutions
            </a>
            <a href="#home-workflow" onClick={(e) => { e.preventDefault(); scrollTo('home-workflow'); }}>
              Workflow
            </a>
            <a href="#home-contact" onClick={(e) => { e.preventDefault(); scrollTo('home-contact'); }}>
              Contact
            </a>
          </nav>

          <div className="home-nav-actions">
            <button
              type="button"
              className="home-btn-login"
              onClick={() => onOpenAuth('login')}
            >
              Login
            </button>
            <button
              type="button"
              className="home-btn-start home-btn-shine"
              onClick={() => onOpenAuth('register')}
            >
              Get Started →
            </button>
          </div>
        </header>

        {/* Hero Main Content */}
        <section className="home-hero">
          <div className="home-hero-copy">
            <span className="home-eyebrow">
              <i /> SMART LOGISTICS FOR A BETTER TOMORROW
            </span>
            <h1>
              Move Smarter.
              <br />
              <span className="home-gradient-text">Manage Further.</span>
            </h1>
            <p>
              FleetFlow is a centralized fleet management and logistics telemetry platform that
              unifies live vehicle tracking, driver dispatch, traffic-aware routing, and shipment
              analytics in real time.
            </p>
            <div className="home-hero-cta">
              <button
                type="button"
                className="home-btn-start lg home-btn-shine"
                onClick={() => onOpenAuth('register')}
              >
                Get Started →
              </button>
              <button
                type="button"
                className="home-btn-demo"
                onClick={() => setDemoOpen(true)}
              >
                <span className="home-demo-play">▶</span> Watch Demo
              </button>
            </div>
            <div className="home-trust-row">
              <span><i>✓</i> Real-Time GPS</span>
              <span><i>✓</i> Traffic-Aware Routes</span>
              <span><i>✓</i> Lower Costs</span>
              <span><i>✓</i> 99.4% On-Time SLA</span>
            </div>
          </div>

          {/* 3D Floating Telemetry Showcase */}
          <div className="home-hero-stage">
            <Tilt3DCard as="div" className="home-live-card" maxTilt={7}>
              <div className="home-live-head">
                <div className="home-live-title">
                  <span className="home-card-kicker">TELEMETRY STREAM</span>
                  <b>Live Vehicle Tracking</b>
                </div>
                <span className="home-live-pill">
                  <i /> Live
                </span>
              </div>

              <div className="home-live-route-box">
                <div className="home-truck-badge">
                  <img src="/fleetflow-logo.png" alt="TRK-101" />
                  <div>
                    <b>TRK-101</b>
                    <small>65 km/h · NH-44</small>
                  </div>
                </div>

                {/* Animated SVG Route Arc with Traveling Pulse */}
                <svg className="home-route-arc" viewBox="0 0 240 64" aria-hidden="true">
                  <defs>
                    <linearGradient id="routeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#10b981" />
                      <stop offset="50%" stopColor="#06b6d4" />
                      <stop offset="100%" stopColor="#3b82f6" />
                    </linearGradient>
                  </defs>
                  <path
                    id="heroRoutePath"
                    className="route-base"
                    d="M14 50 C 72 8, 162 12, 226 44"
                  />
                  <path
                    className="route-flow"
                    d="M14 50 C 72 8, 162 12, 226 44"
                    stroke="url(#routeGrad)"
                  />
                  <circle cx="14" cy="50" r="4.5" className="route-node-start" />
                  <circle cx="226" cy="44" r="4.5" className="route-node-end" />
                  <circle r="5" className="route-travel-dot">
                    <animateMotion dur="3.4s" repeatCount="indefinite" path="M14 50 C 72 8, 162 12, 226 44" />
                  </circle>
                </svg>
              </div>

              <div className="home-live-foot">
                <span>Bangalore → Hyderabad</span>
                <span className="home-eta-chip">ETA 2h 30m</span>
              </div>
            </Tilt3DCard>

            <div className="home-hero-bottom-widgets">
              <Tilt3DCard as="div" className="home-perf-card" maxTilt={6}>
                <div className="home-perf-head">
                  <b>Fleet Performance</b>
                  <small>This Month ⌄</small>
                </div>
                <div className="home-perf-body">
                  <div className="home-svg-donut" aria-label={`${selectedPerfItem.label}: ${selectedPerfItem.pct}%`}>
                    <svg viewBox="0 0 80 80">
                      <circle className="donut-track" cx="40" cy="40" r="31" />
                      <circle
                        className="donut-seg seg-emerald"
                        cx="40"
                        cy="40"
                        r="31"
                        strokeDasharray="152 195"
                        strokeDashoffset="0"
                      />
                      <circle
                        className="donut-seg seg-amber"
                        cx="40"
                        cy="40"
                        r="31"
                        strokeDasharray="24 195"
                        strokeDashoffset="-152"
                      />
                      <circle
                        className="donut-seg seg-cyan"
                        cx="40"
                        cy="40"
                        r="31"
                        strokeDasharray="19 195"
                        strokeDashoffset="-176"
                      />
                    </svg>
                    <span style={{ color: selectedPerfItem.color }}>{selectedPerfItem.pct}%</span>
                  </div>
                  <ul>
                    {PERF_ITEMS.map((item) => (
                      <li
                        key={item.key}
                        className={activePerf === item.key ? 'is-active' : ''}
                        onMouseEnter={() => setActivePerf(item.key)}
                        onClick={() => setActivePerf(item.key)}
                      >
                        <span className="perf-label">
                          <i className={`dot ${item.dotClass}`} /> {item.label}
                        </span>
                        <b>{item.pct}%</b>
                      </li>
                    ))}
                  </ul>
                </div>
              </Tilt3DCard>

              <div className="home-quote-badge">
                <span className="home-sla-tag">LIVE DISPATCH</span>
                <em>Every Shipment</em>
                <strong>A Brighter Tomorrow</strong>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* 6 Feature Cards */}
      <section className="home-section" id="home-features">
        <div className="home-sec-intro" data-reveal="">
          <span className="home-wf-kicker">PLATFORM CAPABILITIES</span>
          <h2>Everything Your Fleet Needs in One Command Center</h2>
        </div>
        <div className="home-features-grid">
          {FEATURES.map((f, idx) => (
            <Tilt3DCard
              key={f.title}
              as="article"
              className="home-feature-card"
              maxTilt={6}
              data-reveal=""
              style={{ '--reveal-delay': `${idx * 70}ms` }}
            >
              <span className={`home-feature-icon ${f.tone}`}>{f.icon}</span>
              <h3>{f.title}</h3>
              <p>{f.desc}</p>
              <button
                type="button"
                className="home-feature-arrow"
                onClick={() => onOpenAuth('login')}
                aria-label={`Open ${f.title}`}
              >
                Explore <span>→</span>
              </button>
            </Tilt3DCard>
          ))}
        </div>
      </section>

      {/* Dark Metrics Strip */}
      <section className="home-section" id="home-solutions" ref={metricsRef}>
        <div className="home-metrics-banner" data-reveal="">
          {METRICS.map((m) => (
            <div key={m.label} className="home-metric-item">
              <AnimatedCounter target={m.target} suffix={m.suffix} active={metricsVisible} />
              <span>{m.label}</span>
            </div>
          ))}
          <button
            type="button"
            className="home-metric-cta"
            onClick={() => onOpenAuth('register')}
          >
            <span>
              Expanding Smarter Logistics <b>Across INDIA</b>
            </span>
            <i>→</i>
          </button>
        </div>
      </section>

      {/* How It Works */}
      <section className="home-section home-workflow-sec" id="home-workflow">
        <div className="home-workflow-head">
          <div data-reveal="">
            <span className="home-wf-kicker">HOW IT WORKS</span>
            <h2>
              From Planning to Delivery
              <br />
              All in One Platform
            </h2>
            <p>
              FleetFlow streamlines your logistics operations with a unified workflow from fleet
              onboarding to live GPS telemetry and executive analytics.
            </p>
          </div>
          <div className="home-wf-grid">
            {WORKFLOW_STEPS.map((w, idx) => (
              <Tilt3DCard
                key={w.step}
                as="div"
                className="home-wf-card"
                maxTilt={6}
                data-reveal=""
                style={{ '--reveal-delay': `${idx * 90}ms` }}
              >
                <span className="home-wf-step">{w.step}</span>
                <span className={`home-wf-icon ${w.tone}`}>{w.icon}</span>
                <b>{w.title}</b>
                <small>{w.desc}</small>
              </Tilt3DCard>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="home-footer" id="home-contact">
        <div className="home-footer-inner">
          <div className="home-brand">
            <span className="home-brand-icon">
              <img src="/fleetflow-logo.png" alt="FleetFlow" />
            </span>
            <span className="home-brand-text dark">
              Fleet<b>Flow</b>
            </span>
          </div>
          <p>© {new Date().getFullYear()} FleetFlow Smart Logistics Platform · All rights reserved.</p>
          <button
            type="button"
            className="home-btn-start home-btn-shine"
            onClick={() => onOpenAuth('login')}
          >
            Open Workspace Login →
          </button>
        </div>
      </footer>

      {/* Interactive Platform Demo Modal */}
      {demoOpen && (
        <div className="home-demo-backdrop" role="dialog" aria-modal="true" aria-label="FleetFlow Interactive Preview">
          <div className="home-demo-modal">
            <div className="home-demo-modal-head">
              <div>
                <span className="home-card-kicker">INTERACTIVE PREVIEW</span>
                <h3>FleetFlow Live Operations Suite</h3>
              </div>
              <button
                type="button"
                className="home-demo-close"
                onClick={() => setDemoOpen(false)}
                aria-label="Close preview"
              >
                ✕
              </button>
            </div>
            <div className="home-demo-grid">
              <div className="home-demo-tile">
                <span className="demo-badge emerald">WebSocket GPS</span>
                <h4>Real-Time Telemetry</h4>
                <p>Hardware GPS pings stream live speed, route progress, and snapped road coordinates.</p>
              </div>
              <div className="home-demo-tile">
                <span className="demo-badge cyan">OSRM Engine</span>
                <h4>4-Mode Route Scoring</h4>
                <p>Compare Fastest, Traffic-Avoidance, Shortest, and Fuel-Efficient corridors instantly.</p>
              </div>
              <div className="home-demo-tile">
                <span className="demo-badge indigo">PDF & Excel</span>
                <h4>Automated Reports</h4>
                <p>Export fleet utilization, maintenance alerts, and delivery SLA summaries in one click.</p>
              </div>
            </div>
            <div className="home-demo-modal-foot">
              <button
                type="button"
                className="home-btn-login dark"
                onClick={() => {
                  setDemoOpen(false);
                  scrollTo('home-features');
                }}
              >
                Explore Features
              </button>
              <button
                type="button"
                className="home-btn-start home-btn-shine"
                onClick={() => {
                  setDemoOpen(false);
                  onOpenAuth('register');
                }}
              >
                Launch Workspace →
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
