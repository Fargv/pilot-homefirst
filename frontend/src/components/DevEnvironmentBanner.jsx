import React from "react";
import "./DevEnvironmentBanner.css";

const isDevelopmentEnvironment = import.meta.env.VITE_APP_ENV === "development";

export default function DevEnvironmentBanner() {
  if (!isDevelopmentEnvironment) {
    return null;
  }

  return <span className="dev-environment-pill" role="status">DEV</span>;
}

export { isDevelopmentEnvironment };
