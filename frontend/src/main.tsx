import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { UacThemeProvider } from "@buschschwick/uac-ui";
import { AuthProvider } from "./auth/AuthContext";
import { App } from "./App";

// Honor the ingress base path for client-side routing.
const basename = (
  (window as { __BASE_PATH__?: string }).__BASE_PATH__ ?? ""
).replace(/\/$/, "");

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <UacThemeProvider>
      <BrowserRouter basename={basename || undefined}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </UacThemeProvider>
  </React.StrictMode>,
);
