"use client";

const TOKEN_KEY = "jobest_auth_token";
const JUDGE_TOKEN_KEY = "jobest_judge_token";

export function getAuthToken(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  return getJudgeDemoToken() ?? window.localStorage.getItem(TOKEN_KEY);
}

export function getJudgeDemoToken(): string | null {
  return window.sessionStorage.getItem(JUDGE_TOKEN_KEY);
}

export function setJudgeDemoToken(token: string) {
  window.sessionStorage.setItem(JUDGE_TOKEN_KEY, token);
}

export function setAuthToken(token: string) {
  window.sessionStorage.removeItem(JUDGE_TOKEN_KEY);
  window.localStorage.setItem(TOKEN_KEY, token);
}

export function clearAuthToken() {
  if (getJudgeDemoToken()) {
    window.sessionStorage.removeItem(JUDGE_TOKEN_KEY);
    return;
  }
  window.localStorage.removeItem(TOKEN_KEY);
}
