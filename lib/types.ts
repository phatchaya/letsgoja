export type User = {
  id: string;
  email: string;
  name: string;
  role: 'buyer' | 'seller' | 'admin';
  phone: string;
  address: string;
  avatar?: string;
  created_at?: string;
  last_login_at?: string;
  line_linked?: boolean;
};
