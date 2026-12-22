// Public settings only. This module is shared by the browser and the server.
export const brand = {
  name: 'Shift Roster',
  employeePrefix: 'EMP',
  accent: '#087457',
  logo: '', // Example: '/logo.svg' for public/logo.svg
  currency: 'USD',
  locale: 'en-US',
}
export const employeeId = (id) => brand.employeePrefix + '-' + (1000 + id)
