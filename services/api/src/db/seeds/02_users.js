import bcrypt from 'bcrypt';
import { SEED_IDS } from '../seed-ids.js';

const BCRYPT_ROUNDS = 10;

/**
 * Seed demo accounts covering all 4 authenticated RBAC roles (idempotent).
 * Password is read from SEED_DEMO_PASSWORD (never hardcoded for production).
 * @param {import('knex').Knex} knex
 */
export async function seed(knex) {
  const demoPassword = process.env.SEED_DEMO_PASSWORD?.trim();
  if (!demoPassword && process.env.NODE_ENV === 'production') {
    throw new Error('SEED_DEMO_PASSWORD is required when seeding in production');
  }

  const passwordHash = await bcrypt.hash(demoPassword || 'DemoCinema@2026!', BCRYPT_ROUNDS);

  await knex('users')
    .insert([
      {
        id: SEED_IDS.users.admin,
        email: 'admin@cinema.local',
        password_hash: passwordHash,
        full_name: 'Quản Trị Viên Hệ Thống',
        phone: '0901000001',
        role: 'admin',
        cinema_id: null,
        is_email_verified: true,
        is_active: true,
      },
      {
        id: SEED_IDS.users.managerHcm,
        email: 'manager.hcm@cinema.local',
        password_hash: passwordHash,
        full_name: 'Nguyễn Văn Quản Lý',
        phone: '0901000002',
        role: 'manager',
        cinema_id: SEED_IDS.cinemas.hcmDongKhoi,
        is_email_verified: true,
        is_active: true,
      },
      {
        id: SEED_IDS.users.staffHcm,
        email: 'staff.hcm@cinema.local',
        password_hash: passwordHash,
        full_name: 'Trần Thị Nhân Viên',
        phone: '0901000003',
        role: 'staff',
        cinema_id: SEED_IDS.cinemas.hcmDongKhoi,
        is_email_verified: true,
        is_active: true,
      },
      {
        id: SEED_IDS.users.customer,
        email: 'customer@cinema.local',
        password_hash: passwordHash,
        full_name: 'Lê Minh Khách Hàng',
        phone: '0901000004',
        role: 'customer',
        cinema_id: null,
        is_email_verified: true,
        is_active: true,
      },
    ])
    .onConflict('id')
    .ignore();
}
