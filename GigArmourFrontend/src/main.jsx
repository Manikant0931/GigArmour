import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { ClerkProvider } from "@clerk/react";

import App from "./App.jsx";
import ErrorBoundary from "./components/ErrorBoundary";
import { AuthProvider } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import "./index.css";
import "./styles/tokens.css";

const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

if (!publishableKey) {
  throw new Error(
    "VITE_CLERK_PUBLISHABLE_KEY is missing. Add it to your .env file and restart the dev server."
  );
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <ErrorBoundary>
      <ThemeProvider>
        <ClerkProvider publishableKey={publishableKey} afterSignOutUrl="/">
          <AuthProvider>
            <App />
          </AuthProvider>
        </ClerkProvider>
      </ThemeProvider>
    </ErrorBoundary>
  </StrictMode>
);
