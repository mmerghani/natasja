import { createContext, useContext } from 'react';

export const AdminSessionContext = createContext({
  me: null,
  logout: async () => {},
  refreshMe: async () => {},
});

export function useAdminMe() {
  return useContext(AdminSessionContext);
}
