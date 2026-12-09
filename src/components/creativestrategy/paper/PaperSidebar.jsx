// The "paper" look's navigation: a floating rounded panel beside the page,
// instead of a bare column of buttons. Tabs are grouped under small headings
// and a soft highlight glides to whichever one the pointer is over.
import { useState } from "react";
import PropTypes from "prop-types";
import { ArrowLeft, LogOut, PanelLeftClose, PanelLeftOpen, Sparkles } from "lucide-react";
import rocket from "@/assets/rocket2.webp";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { ThemeSwitch, otherTheme, themeLabel } from "../theme";

/** Tooltip to the right of an icon-only control; the plain control otherwise. */
function Tip({ label, show, children }) {
  if (!show) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={10} className="csp-scope csp-nav-tip rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-800 shadow-md">{label}</TooltipContent>
    </Tooltip>
  );
}
Tip.propTypes = { label: PropTypes.string.isRequired, show: PropTypes.bool, children: PropTypes.element.isRequired };

/** Tabs in their existing order, split wherever the group name changes. */
function groupNav(nav) {
  const groups = [];
  for (const item of nav) {
    const last = groups[groups.length - 1];
    if (last && last.label === item.group) last.items.push(item);
    else groups.push({ label: item.group, items: [item] });
  }
  return groups;
}

export default function PaperSidebar({
  nav, activeTab, onSelect, staleTabs = {}, compact = false, canCollapse = true, collapsed = false, onToggleCollapsed,
  onLauncher, userName, profilePicUrl, onLogout, theme, onThemeChange,
}) {
  // The hover highlight: one element that moves to the hovered tab. `jump`
  // places it without sliding the first time the pointer enters the list.
  const [glide, setGlide] = useState({ top: 0, height: 36, on: false, jump: true });
  const moveGlide = (event) => {
    const { offsetTop, offsetHeight } = event.currentTarget;
    setGlide((current) => ({ top: offsetTop, height: offsetHeight, on: true, jump: !current.on }));
  };
  const hideGlide = () => setGlide((current) => ({ ...current, on: false }));

  return (
    <aside className={cn("csp-nav", compact && "is-compact")}>
      <TooltipProvider delayDuration={100}>
        <div className="csp-nav__brand">
          <img src={rocket} alt="" />
          {!compact && <strong>Creative Strategy</strong>}
          {!compact && canCollapse && (
            <Tip label="Collapse sidebar" show>
              <button type="button" className="csp-icon-btn" onClick={onToggleCollapsed} aria-label="Collapse sidebar">
                <PanelLeftClose />
              </button>
            </Tip>
          )}
        </div>

        <Tip label="Back to launcher" show={compact}>
          <button type="button" className="csp-nav__launcher" onClick={onLauncher} aria-label="Back to launcher">
            <ArrowLeft />
            {!compact && <span>Back to launcher</span>}
          </button>
        </Tip>

        <nav className="csp-nav__list" onMouseLeave={hideGlide}>
          <span
            className={cn("csp-nav__glider", glide.on && "is-on", glide.jump && "is-jump")}
            style={{ height: glide.height, transform: `translateY(${glide.top}px)` }}
            aria-hidden="true"
          />
          {groupNav(nav).map((group) => (
            <div key={group.label || group.items[0].key} className="csp-nav__group">
              {!compact && group.label && <p className="csp-nav__heading">{group.label}</p>}
              {group.items.map(({ key, label, icon: Icon }) => {
                const stale = Boolean(staleTabs[key]);
                return (
                  <Tip key={key} label={stale ? `${label} (out of date, re-run it)` : label} show={compact}>
                    <button
                      type="button"
                      data-cs-nav={key}
                      onClick={() => onSelect(key)}
                      onMouseEnter={moveGlide}
                      onFocus={moveGlide}
                      onBlur={hideGlide}
                      aria-label={compact ? label : undefined}
                      aria-current={activeTab === key ? "page" : undefined}
                      title={!compact && stale ? `${label} is out of date. Open it to re-run.` : undefined}
                      className={cn("csp-nav__item", activeTab === key && "is-active")}
                    >
                      <span className="csp-nav__icon">
                        <Icon />
                        {stale && <span className="csp-nav__dot" aria-hidden="true" />}
                      </span>
                      {!compact && <span className="csp-nav__label">{label}</span>}
                      {!compact && stale && <span className="csp-nav__tag">Stale</span>}
                    </button>
                  </Tip>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="csp-nav__footer">
          {compact ? (
            <>
              <Tip label={`Switch to ${themeLabel(otherTheme(theme)).toLowerCase()}`} show>
                <button type="button" className="csp-nav__square" onClick={() => onThemeChange(otherTheme(theme))} aria-label={`Switch to ${themeLabel(otherTheme(theme)).toLowerCase()}`}>
                  <Sparkles />
                </button>
              </Tip>
              {canCollapse && collapsed && (
                <Tip label="Expand sidebar" show>
                  <button type="button" className="csp-nav__square" onClick={onToggleCollapsed} aria-label="Expand sidebar">
                    <PanelLeftOpen />
                  </button>
                </Tip>
              )}
              <Tip label="Log out" show>
                <button type="button" className="csp-nav__square" onClick={onLogout} aria-label="Log out">
                  <LogOut />
                </button>
              </Tip>
            </>
          ) : (
            <>
              <ThemeSwitch theme={theme} onChange={onThemeChange} />
              <div className="csp-nav__user">
                <img src={profilePicUrl || "/placeholder.svg"} alt="" />
                <span title={userName}>{userName}</span>
                <button type="button" className="csp-icon-btn" onClick={onLogout} aria-label="Log out" title="Log out">
                  <LogOut />
                </button>
              </div>
            </>
          )}
        </div>
      </TooltipProvider>
    </aside>
  );
}

PaperSidebar.propTypes = {
  nav: PropTypes.arrayOf(PropTypes.shape({ key: PropTypes.string.isRequired, label: PropTypes.string.isRequired, icon: PropTypes.elementType.isRequired, group: PropTypes.string })).isRequired,
  activeTab: PropTypes.string.isRequired,
  onSelect: PropTypes.func.isRequired,
  staleTabs: PropTypes.object,
  compact: PropTypes.bool,
  canCollapse: PropTypes.bool,
  collapsed: PropTypes.bool,
  onToggleCollapsed: PropTypes.func.isRequired,
  onLauncher: PropTypes.func.isRequired,
  userName: PropTypes.string,
  profilePicUrl: PropTypes.string,
  onLogout: PropTypes.func.isRequired,
  theme: PropTypes.string.isRequired,
  onThemeChange: PropTypes.func.isRequired,
};
