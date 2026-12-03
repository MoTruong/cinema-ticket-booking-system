import bcrypt from 'bcrypt';
import { SEED_IDS } from '../seed-ids.js';

const BCRYPT_ROUNDS = 10;

const DEMO_USERS = [
  {
    id: SEED_IDS.users.admin,
    email: 'admin@cinema.local',
    full_name: 'Quản Trị Viên Hệ Thống',
    phone: '0901000001',
    role: 'admin',
    cinema_id: null,
  },
  {
    id: SEED_IDS.users.managerHcm,
    email: 'manager.hcm@cinema.local',
    full_name: 'Nguyễn Văn Quản Lý (HCM)',
    phone: '0901000002',
    role: 'manager',
    cinema_id: SEED_IDS.cinemas.hcmDongKhoi,
  },
  {
    id: SEED_IDS.users.staffHcm,
    email: 'staff.hcm@cinema.local',
    full_name: 'Trần Thị Nhân Viên (HCM)',
    phone: '0901000003',
    role: 'staff',
    cinema_id: SEED_IDS.cinemas.hcmDongKhoi,
  },
  {
    id: SEED_IDS.users.managerHn,
    email: 'manager.hn@cinema.local',
    full_name: 'Phạm Quốc Quản Lý (HN)',
    phone: '0901000005',
    role: 'manager',
    cinema_id: SEED_IDS.cinemas.hnBaTrieu,
  },
  {
    id: SEED_IDS.users.staffHn,
    email: 'staff.hn@cinema.local',
    full_name: 'Hoàng Lan Nhân Viên (HN)',
    phone: '0901000006',
    role: 'staff',
    cinema_id: SEED_IDS.cinemas.hnBaTrieu,
  },
  {
    id: SEED_IDS.users.customer,
    email: 'customer@cinema.local',
    full_name: 'Lê Minh Khách Hàng',
    phone: '0901000004',
    role: 'customer',
    cinema_id: null,
  },
];

/**
 * Seed demo accounts covering all 4 authenticated RBAC roles and both cinemas (idempotent).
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

  await knex('users').insert(rows).onConflict('id').ignore();
}
