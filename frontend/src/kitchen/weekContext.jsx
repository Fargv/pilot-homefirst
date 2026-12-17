import React, { createContext, useContext, useMemo, useState } from "react";

import { localDay, mondayOf } from "./utils/calendar.js";

function normalizeWeekStart(value) {
  return mondayOf(value) || mondayOf(localDay());
}

const ActiveWeekContext = createContext(null);

export function ActiveWeekProvider({ children }) {
  const [activeWeek, setActiveWeekState] = useState(() => normalizeWeekStart(""));

  const setActiveWeek = (valueOrUpdater) => {
    setActiveWeekState((prev) => {
      const resolved = typeof valueOrUpdater === "function" ? valueOrUpdater(prev) : valueOrUpdater;
      return normalizeWeekStart(resolved);
    });
  };

  const contextValue = useMemo(() => ({ activeWeek, setActiveWeek }), [activeWeek]);
  return <ActiveWeekContext.Provider value={contextValue}>{children}</ActiveWeekContext.Provider>;
}

export function useActiveWeek() {
  const context = useContext(ActiveWeekContext);
  if (!context) {
    throw new Error("useActiveWeek debe usarse dentro de ActiveWeekProvider");
  }
  return context;
}
