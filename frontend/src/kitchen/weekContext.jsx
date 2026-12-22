import React, { createContext, useContext, useMemo, useState } from "react";

import { createWriteQueue } from "./utils/writeQueue.js";
import { localDay, mondayOf } from "./utils/calendar.js";

function normalizeWeekStart(value) {
  return mondayOf(value) || mondayOf(localDay());
}

const ActiveWeekContext = createContext(null);

import { useAuth } from "./auth";

export function useRememberedView(name, fallback, valid) {
  const { user } = useAuth();
  const id = user?.id || user?._id;
  const key = id && `lunchfy:view:${id}:${user.activeHouseholdId || user.householdId}:${name}`;
  const [value, setValue] = useState(() => {
    try {
      const saved = key && localStorage.getItem(key);
      if (saved && valid(saved)) return saved;
    } catch { /* Private browsing */ }
    return fallback;
  });
  React.useEffect(() => {
    try { if (key && valid(value)) localStorage.setItem(key, value); } catch { /* Storage disabled */ }
  }, [key, value, valid]);
  return [value, setValue];
}

export function ActiveWeekProvider({ children }) {
  // This provider lives across route changes and remounts on account/household change.
  const [shoppingWrites] = useState(createWriteQueue);
  React.useLayoutEffect(() => () => shoppingWrites.close(), [shoppingWrites]);
  const [activeWeek, setActiveWeekState] = useRememberedView("week", normalizeWeekStart(""), day => mondayOf(day) === day);

  const setActiveWeek = (valueOrUpdater) => {
    setActiveWeekState((prev) => {
      const resolved = typeof valueOrUpdater === "function" ? valueOrUpdater(prev) : valueOrUpdater;
      return normalizeWeekStart(resolved);
    });
  };

  const contextValue = useMemo(() => ({ activeWeek, setActiveWeek, shoppingWrites }), [activeWeek]);
  return <ActiveWeekContext.Provider value={contextValue}>{children}</ActiveWeekContext.Provider>;
}

export function useActiveWeek() {
  const context = useContext(ActiveWeekContext);
  if (!context) {
    throw new Error("useActiveWeek debe usarse dentro de ActiveWeekProvider");
  }
  return context;
}
