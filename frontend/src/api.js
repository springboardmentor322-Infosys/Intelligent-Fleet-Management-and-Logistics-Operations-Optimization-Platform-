
import axios from "axios";

const unauthenticatedEndpoints = new Set(["/auth/login", "/auth/register"]);

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://127.0.0.1:8000",
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  const endpoint = config.url?.split("?")[0];
  if (!unauthenticatedEndpoints.has(endpoint)) {
    const token = localStorage.getItem("fleetflow_token");
    if (token) {
      config.headers.set("Authorization", `Bearer ${token}`);
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const endpoint = error.config?.url?.split("?")[0];
    if (
      error.response?.status === 401 &&
      !unauthenticatedEndpoints.has(endpoint) &&
      localStorage.getItem("fleetflow_token")
    ) {
      localStorage.removeItem("fleetflow_token");
      window.dispatchEvent(new Event("fleetflow:unauthorized"));
    }

    return Promise.reject(error);
  }
);

export default api;
