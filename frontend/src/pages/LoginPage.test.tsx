import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { UacThemeProvider } from "@buschschwick/uac-ui";
import type { ReactNode } from "react";
import { ApiError } from "../api/client";
import { LoginPage } from "./LoginPage";

// vi.mock is hoisted; use vi.hoisted so the factory can reference the mock fn.
const mockLogin = vi.hoisted(() => vi.fn());

vi.mock("../auth/AuthContext", () => ({
  useAuth: () => ({
    login: mockLogin,
    user: null,
    loading: false,
    logout: vi.fn(),
  }),
}));

function Wrapper({ children }: { children: ReactNode }) {
  return <UacThemeProvider>{children}</UacThemeProvider>;
}

beforeEach(() => {
  mockLogin.mockReset();
});

describe("LoginPage", () => {
  it("renders the app name", () => {
    render(<LoginPage />, { wrapper: Wrapper });
    expect(screen.getByText(/vinyl/i)).toBeInTheDocument();
  });

  it("renders a Sign in button", () => {
    render(<LoginPage />, { wrapper: Wrapper });
    expect(
      screen.getByRole("button", { name: /sign in/i }),
    ).toBeInTheDocument();
  });

  it("renders username and password inputs", () => {
    render(<LoginPage />, { wrapper: Wrapper });
    const inputs = document.querySelectorAll("input");
    expect(inputs.length).toBeGreaterThanOrEqual(2);
    const types = Array.from(inputs).map((i) => i.type);
    expect(types).toContain("password");
  });

  it("calls login with the entered credentials on submit", async () => {
    mockLogin.mockResolvedValueOnce(undefined);
    render(<LoginPage />, { wrapper: Wrapper });

    const [usernameInput, passwordInput] = document.querySelectorAll("input");
    fireEvent.change(usernameInput, { target: { value: "admin" } });
    fireEvent.change(passwordInput, { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith("admin", "secret123");
    });
  });

  it("displays an error message when login fails", async () => {
    mockLogin.mockRejectedValueOnce(new ApiError("Invalid credentials", 401));
    render(<LoginPage />, { wrapper: Wrapper });

    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByText("Invalid credentials")).toBeInTheDocument();
    });
  });

  it("disables the submit button while the request is in flight", async () => {
    let resolve!: () => void;
    mockLogin.mockReturnValueOnce(
      new Promise<void>((r) => {
        resolve = r;
      }),
    );
    render(<LoginPage />, { wrapper: Wrapper });

    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /signing in/i }),
      ).toBeDisabled();
    });

    await act(async () => { resolve(); });
  });
});
