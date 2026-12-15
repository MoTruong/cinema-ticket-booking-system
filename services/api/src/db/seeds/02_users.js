import bcrypt from 'bcrypt';
import { SEED_IDS } from '../seed-ids.js';

const BCRYPT_ROUNDS = 10;

export const DEMO_USERS = [
  {
    id: SEED_IDS.users.admin,
    email: 'admin@cinema.local',
    full_name: 'Quản Trị Viên Hệ Thống',
    phone: '0901000001',
    role: 'admin',
    cinema_id: null,
  },
  {
    id: SEED_IDS.users.managerLangDaiHoc,
    email: 'manager.langdaihoc@cinema.local',
    full_name: 'Nguyễn Văn Quản Lý (Làng Đại Học)',
    phone: '0901000002',
    role: 'manager',
    cinema_id: SEED_IDS.cinemas.langDaiHoc,
  },
  {
    id: SEED_IDS.users.staffLangDaiHoc,
    email: 'staff.langdaihoc@cinema.local',
    full_name: 'Trần Thị Nhân Viên (Làng Đại Học)',
    phone: '0901000003',
    role: 'staff',
    cinema_id: SEED_IDS.cinemas.langDaiHoc,
  },
  {
    id: SEED_IDS.users.managerTanPhu,
    email: 'manager.tanphu@cinema.local',
    full_name: 'Phạm Quốc Quản Lý (Tân Phú)',
    phone: '0901000005',
    role: 'manager',
    cinema_id: SEED_IDS.cinemas.tanPhu,
  },
  {
    id: SEED_IDS.users.staffTanPhu,
    email: 'staff.tanphu@cinema.local',
    full_name: 'Hoàng Lan Nhân Viên (Tân Phú)',
    phone: '0901000006',
    role: 'staff',
    cinema_id: SEED_IDS.cinemas.tanPhu,
  },
  {
    id: SEED_IDS.users.managerBenThanh,
    email: 'manager.benthanh@cinema.local',
    full_name: 'Đặng Minh Quản Lý (Bến Thành)',
    phone: '0901000007',
    role: 'manager',
    cinema_id: SEED_IDS.cinemas.benThanh,
  },
  {
    id: SEED_IDS.users.staffBenThanh,
    email: 'staff.benthanh@cinema.local',
    full_name: 'Võ Thị Nhân Viên (Bến Thành)',
    phone: '0901000008',
    role: 'staff',
    cinema_id: SEED_IDS.cinemas.benThanh,
  },
  {
    id: SEED_IDS.users.managerBinhChanh,
    email: 'manager.binhchanh@cinema.local',
    full_name: 'Bùi Thanh Quản Lý (Bình Chánh)',
    phone: '0901000009',
    role: 'manager',
    cinema_id: SEED_IDS.cinemas.binhChanh,
  },
  {
    id: SEED_IDS.users.staffBinhChanh,
    email: 'staff.binhchanh@cinema.local',
    full_name: 'Lý Ngọc Nhân Viên (Bình Chánh)',
    phone: '0901000010',
    role: 'staff',
    cinema_id: SEED_IDS.cinemas.binhChanh,
  },
  {
    id: SEED_IDS.users.managerTanBinh,
    email: 'manager.tanbinh@cinema.local',
    full_name: 'Ngô Hoàng Quản Lý (Tân Bình)',
    phone: '0901000011',
    role: 'manager',
    cinema_id: SEED_IDS.cinemas.tanBinh,
  },
  {
    id: SEED_IDS.users.staffTanBinh,
    email: 'staff.tanbinh@cinema.local',
    full_name: 'Phan Thu Nhân Viên (Tân Bình)',
    phone: '0901000012',
    role: 'staff',
    cinema_id: SEED_IDS.cinemas.tanBinh,
  },
  {
    id: SEED_IDS.users.customer,
    email: 'customer@cinema.local',
    full_name: 'Lê Minh Khách Hàng',
    phone: '0901000004',
    role: 'customer',
    cinema_id: null,
  },
  {
    id: SEED_IDS.users.customer2,
    email: 'customer2@cinema.local',
    full_name: 'Nguyễn Thảo Khách Hàng',
    phone: '0901000013',
    role: 'customer',
    cinema_id: null,
  },
];

/**
 * Seed demo accounts covering all 4 authenticated RBAC roles across all 5 AURA cinemas (idempotent).
 * Together with unauthenticated `guest` checkout/lookup, this covers all 5 roles for demo.
 * Password is read strictly from SEED_DEMO_PASSWORD (never hardcoded) and hashed individually per user.
 * @param {import('knex').Knex} knex
 */
export async function seed(knex) {
  const demoPassword = process.env.SEED_DEMO_PASSWORD?.trim();
  if (!demoPassword) {
    throw new Error(
      'Missing required environment variable SEED_DEMO_PASSWORD for seeding demo users (see .env.example)',
    );
  }

  const rows = await Promise.all(
    DEMO_USERS.map(async (user) => ({
      ...user,
      password_hash: await bcrypt.hash(demoPassword, BCRYPT_ROUNDS),
      is_email_verified: true,
      is_active: true,
    })),
  );

  await knex('users')
    .insert(rows)
    .onConflict('id')
    .merge([
      'email',
      'password_hash',
      'full_name',
      'phone',
      'role',
      'cinema_id',
      'is_email_verified',
      'is_active',
    ]);
}
