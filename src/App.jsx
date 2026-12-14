import { Outlet, useLocation } from "react-router-dom";
import MetaOutageBanner from "./components/MetaOutageBanner";

// Pages that don't get the outage bar here: public pages shared outside the app,
// TikTok pages (not affected), and login/signup (Login renders the bar inside its own layout).
const NO_BANNER_PATHS = [
  "/terms-of-service",
  "/privacy-policy",
  "/qa/",
  "/report/",
  "/mcp-review/",
  "/tiktok",
  "/login",
  "/signup",
];

function App() {
  const { pathname } = useLocation();
  const hideBanner = NO_BANNER_PATHS.some((p) => pathname.startsWith(p));

  return (
    <>
      {!hideBanner && <MetaOutageBanner />}
      <Outlet />
    </>
  );
}

export default App;
