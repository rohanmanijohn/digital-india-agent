import { useEffect, useState } from "react";
import ChatPanel from "./components/ChatPanel.jsx";

const PAGE = { en: "Analyse feedback", hi: "प्रतिक्रिया विश्लेषण" };

const TEXT = {
  en: {
    title: "Citizen Feedback Analysis Portal",
    sub: "Aspect-based analysis and grounded reply drafting for India’s digital public services",
    notice: "Research prototype · Not an official Government of India service",
    skip: "Skip to main content",
    home: "Home",
    lang: "हिन्दी",
  },
  hi: {
    title: "नागरिक प्रतिक्रिया विश्लेषण पोर्टल",
    sub: "भारत की डिजिटल सार्वजनिक सेवाओं के लिए पहलू-आधारित विश्लेषण और आधारित उत्तर",
    notice: "शोध प्रोटोटाइप · भारत सरकार की आधिकारिक सेवा नहीं",
    skip: "मुख्य सामग्री पर जाएँ",
    home: "मुखपृष्ठ",
    lang: "English",
  },
};

const PAGE_INTRO = "Chat with the agent: send a citizen review of a government app and it replies with its analysis and a grounded draft reply. A support officer approves every reply.";

function Emblem() {
  // neutral project mark (speech bubble with a check), deliberately not a government emblem
  return (
    <svg className="emblem" viewBox="0 0 64 64" role="img" aria-label="Citizen Feedback Analysis Portal logo">
      <circle cx="32" cy="32" r="30" fill="#12355b" />
      <circle cx="32" cy="32" r="26" fill="none" stroke="#ff9933" strokeWidth="2" />
      <path d="M18 20h28a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4H30l-8 7v-7h-4a4 4 0 0 1-4-4V24a4 4 0 0 1 4-4z" fill="#fff" />
      <path d="M24 31l5 5 11-11" fill="none" stroke="#138808" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function App() {
  const [lang, setLang] = useState("en");
  const [scale, setScale] = useState(100);
  const t = TEXT[lang];

  useEffect(() => {
    document.documentElement.style.fontSize = `${scale}%`;
  }, [scale]);

  return (
    <div className="gov">
      <a className="skip" href="#main">{t.skip}</a>

      <div className="utility">
        <div className="wrap utility-inner">
          <span className="notice">{t.notice}</span>
          <div className="utility-tools">
            <span className="tool-label">Text size</span>
            <button className="tool" onClick={() => setScale(90)} aria-label="Smaller text">A-</button>
            <button className="tool" onClick={() => setScale(100)} aria-label="Normal text">A</button>
            <button className="tool" onClick={() => setScale(112)} aria-label="Larger text">A+</button>
            <span className="sep" aria-hidden="true">|</span>
            <button className="tool lang" onClick={() => setLang(lang === "en" ? "hi" : "en")}>{t.lang}</button>
          </div>
        </div>
      </div>
      <div className="tricolour" aria-hidden="true"><span /><span /><span /></div>

      <header className="masthead">
        <div className="wrap masthead-inner">
          <Emblem />
          <div className="brand">
            <div className="brand-title">{t.title}</div>
            <div className="brand-sub">{t.sub}</div>
          </div>
          <div className="masthead-right">
            <div className="org">QM 640 Data Analytics Capstone</div>
            <div className="org-sub">Walsh College · Research prototype</div>
          </div>
        </div>
      </header>

      <div className="pagehead">
        <div className="wrap">
          <div className="crumbs"><span>{t.home}</span> <span aria-hidden="true">›</span> <span>{PAGE[lang]}</span></div>
          <h1>{PAGE[lang]}</h1>
          <p className="intro">{PAGE_INTRO}</p>
        </div>
      </div>

      <main id="main" className="wrap content">
        <ChatPanel />
      </main>

      <footer className="govfoot">
        <div className="wrap foot-cols">
          <div>
            <h4>About this portal</h4>
            <p>A research prototype that reads public app-store reviews of eight Digital India apps, finds what has failed, and drafts replies grounded in each agency’s own published answers.</p>
          </div>
          <div>
            <h4>Data</h4>
            <p>35,294 public Google Play reviews, October 2025 – September 2026. UMANG, DigiLocker, mAadhaar, BHIM, Aarogya Setu, ABHA, mParivahan, IRCTC Rail Connect.</p>
          </div>
          <div>
            <h4>Technology</h4>
            <p>Google Agent Development Kit · open-weight models on Groq · retrieval-augmented generation · FastAPI · React</p>
          </div>
          <div>
            <h4>Disclaimer</h4>
            <p>Not affiliated with, or endorsed by, any Government of India ministry or department. Drafts are never sent automatically.</p>
          </div>
        </div>
        <div className="foot-bottom">
          <div className="wrap">Developed by Rohan Mani John · Mentor: Pralhad Teggi · github.com/rohanmanijohn/digital-india-agent</div>
        </div>
      </footer>
    </div>
  );
}
