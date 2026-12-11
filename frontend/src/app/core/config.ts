// Sa sariling computer: local backend. Kapag naka-deploy: backend sa Render.
// 127.0.0.1 (hindi localhost) para iwas sa mabagal na IPv6 lookup ng Windows.
const local = ['localhost', '127.0.0.1'].includes(window.location.hostname);
export const API_URL = local ? 'http://127.0.0.1:8000/api' : 'https://ccdiportal-api.onrender.com/api';