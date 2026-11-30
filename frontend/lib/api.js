import axios from "axios";

const api = axios.create({ baseURL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000" });

api.interceptors.request.use((config) => {
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (error) => {
    const onLogin = typeof window !== "undefined" && window.location.pathname === "/login";
    if (error.response?.status === 401 && !onLogin) {
      localStorage.removeItem("token");
      window.location.href = "/login";
    }
    return Promise.reject(error);
  }
);

export default api;

// Every tab of a browser shares one login. If another tab signs in as someone else (for example while signing up a test driver),
// reload this tab so it does not keep showing one person's pages with another person's login.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => { if (e.key === "token") window.location.reload(); });
}
