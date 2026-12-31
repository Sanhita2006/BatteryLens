import { useEffect, useRef, useState } from "react";
import { useEstimator } from "./hooks/useEstimator";
import { ActiveTab, Footer, Header, NAV, type Route } from "./components/Shell";
import { FxLayers } from "./components/fx";
import { initFx } from "./lib/fx";
import { initPlasma } from "./lib/plasma";
import EstimatorPage from "./pages/EstimatorPage";
import ValidationPage from "./pages/ValidationPage";
import MethodologyPage from "./pages/MethodologyPage";
import WelcomePage from "./pages/WelcomePage";
import { ForgotPage, LoginPage, ResetPage, SignupPage, VerifyPage } from "./pages/AuthPages";
import AccountPage, { SECTIONS, type AccountSection } from "./pages/AccountPage";
import AssistantWidget from "./components/AssistantWidget";
import { useAssistant } from "./hooks/useAssistant";
import { useAuth } from "./hooks/useAuth";
import { pageOf } from "./lib/assistantTopics";
import { VehicleContext, applyAnalysis, applyListing, applyVehicle } from "./components/AccountActions";
import Opening from "./components/Opening";
import DoomsdayIntro, { introPlayed } from "./components/DoomsdayIntro";
import { prefersReducedMotion } from "./lib/fx";

type View = Route | "welcome";
const ACCOUNT_VIEWS = ["login", "signup", "forgot", "reset", "verify", "account"];

// The bare URL (no hash) is the welcome page. Dashboard routes keep their own hashes, so refresh and deep links stay put.
// Optional account routes: #/login, #/signup, #/forgot, #/reset/<token>, #/account[/<section>]
function hashParts(): string[] {
  return window.location.hash.replace("#/", "").replace("#", "").split("/");
}
function tabFromHash(): View {
  const [h] = hashParts();
  if (ACCOUNT_VIEWS.includes(h)) return h as View;
  return NAV.some((n) => n.id === h) ? (h as ActiveTab) : "welcome";
}
function accountSectionFromHash(): AccountSection {
  const sec = hashParts()[1];
  return SECTIONS.some((x) => x.id === sec) ? (sec as AccountSection) : "profile";
}

export default function App() {
  const [activeTab, setActiveTab] = useState<View>(tabFromHash)
  // The doomsday intro plays once per page load, only when the page opens on the welcome route.
  const [intro, setIntro] = useState(() => !introPlayed && tabFromHash() === "welcome");
  const [flash, setFlash] = useState<"off" | "in" | "out">("off");;
  const [vehicleId, setVehicleId] = useState<number | null>(null);
  const [hashTick, setHashTick] = useState(0);
  // Estimator state lives here so inputs survive switching tabs and the header PDF button works everywhere.
  const estimator = useEstimator();
  const { user } = useAuth();
  const assistant = useAssistant(user?.id ?? null);

  useEffect(() => initFx(), []);
  useEffect(() => initPlasma(), []);

  // Returning to the welcome page (e.g. Back from the dashboard) starts at the title screen, not mid-dashboard scroll.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (activeTab === "welcome") window.scrollTo({ top: 0 });
  }, [activeTab]);

  useEffect(() => {
    const onHash = () => {
      setActiveTab(tabFromHash());
      setHashTick((n) => n + 1);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const navigate = (t: string) => {
    window.location.hash = `/${t}`;
    setActiveTab(t.split("/")[0] as View);
    setHashTick((n) => n + 1);
    window.scrollTo({ top: 0 });
  };

  // Welcome -> dashboard: green light wipes in, the dashboard swaps underneath, then the light fades out.
  const enterDashboard = () => {
    if (prefersReducedMotion()) {
      navigate("estimator");
      return;
    }
    setFlash("in");
    window.setTimeout(() => {
      navigate("estimator");
      setFlash("out");
      window.setTimeout(() => setFlash("off"), 700);
    }, 460);
  };

  if (activeTab === "welcome") {
    return (
      <>
        <FxLayers />
        <Opening>{(live) => <WelcomePage onEnter={enterDashboard} live={live} autoFocus={false} />}</Opening>
        {intro && <DoomsdayIntro onDone={() => setIntro(false)} />}
        {flash !== "off" && <div className="enter-flash" data-state={flash} aria-hidden="true" />}
      </>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <FxLayers />
      {flash !== "off" && <div className="enter-flash" data-state={flash} aria-hidden="true" />}
      <Header active={activeTab} onNavigate={navigate} onPdf={estimator.handleDownloadPdf} />
      <VehicleContext.Provider value={{ vehicleId, setVehicleId, go: navigate }}>
        <div className="flex-1" key={activeTab}>
          <div className="page-in">
            {activeTab === "estimator" && <EstimatorPage s={estimator} />}
            {activeTab === "validation" && <ValidationPage />}
            {activeTab === "methodology" && <MethodologyPage />}
            {activeTab === "login" && <LoginPage onNavigate={navigate} />}
            {activeTab === "signup" && <SignupPage onNavigate={navigate} />}
            {activeTab === "forgot" && <ForgotPage onNavigate={navigate} />}
            {activeTab === "reset" && <ResetPage token={hashParts()[1] ?? ""} onNavigate={navigate} />}
            {activeTab === "verify" && <VerifyPage token={hashParts()[1] ?? ""} onNavigate={navigate} />}
            {activeTab === "account" && (
              <AccountPage
                section={accountSectionFromHash()}
                onNavigate={navigate}
                handlers={{
                  useVehicle: (v) => { setVehicleId(v.id); applyVehicle(estimator, v); },
                  openAnalysis: (a) => { setVehicleId(a.vehicleId); applyAnalysis(estimator, a); },
                  openListing: (l) => applyListing(estimator, l),
                }}
              />
            )}
          </div>
        </div>
      </VehicleContext.Provider>
      <Footer onNavigate={navigate} />
      <AssistantWidget chat={assistant} page={pageOf(activeTab)} estimator={estimator} signedIn={!!user} />
    </div>
  );
}
