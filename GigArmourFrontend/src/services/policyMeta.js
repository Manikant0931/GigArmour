import api from "../api/axios";

let cachedMeta = null;
let inFlightRequest = null;

export const getCachedPolicyMeta = () => cachedMeta;

export const fetchPolicyMeta = ({ force = false } = {}) => {
  if (!force && cachedMeta) {
    return Promise.resolve(cachedMeta);
  }

  if (!inFlightRequest) {
    inFlightRequest = api
      .get("/policies/meta")
      .then((response) => {
        cachedMeta = response.data || {};
        return cachedMeta;
      })
      .finally(() => {
        inFlightRequest = null;
      });
  }

  return inFlightRequest;
};
