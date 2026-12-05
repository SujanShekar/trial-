import request from 'supertest';
import app from '../app';
import { authHeader, prismaMock } from './setup';
import bcrypt from 'bcryptjs';
import { issueAuthToken } from '../auth/token';

describe('Auth API', () => {
  const password = 'password123';
  const hashedPassword = 'hashed_password';

  it('should register a new user when requested by an Admin', async () => {
    prismaMock.user.create.mockResolvedValue({
      id: 'user-1',
      fullName: 'Test User',
      email: 'test@example.com',
      role: 'Admin',
      phone: '1234567890',
      password: hashedPassword,
      createdAt: new Date()
    } as any);

    const res = await request(app)
      .post('/api/auth/register')
      .set(authHeader('Admin'))
      .send({
        fullName: 'Test User',
        email: 'test@example.com',
        phone: '1234567890',
        role: 'Admin',
        password: password
      });

    expect(res.status).toBe(201);
    expect(res.body).not.toHaveProperty('password');
    expect(res.body).toHaveProperty('email', 'test@example.com');
  });

  it('blocks unauthenticated or non-Admin requests to /api/auth/register', async () => {
    const unauth = await request(app)
      .post('/api/auth/register')
      .send({ fullName: 'Hacker', email: 'h@example.com', role: 'Admin', password });
    expect(unauth.status).toBe(401);

    const driver = await request(app)
      .post('/api/auth/register')
      .set(authHeader('Driver'))
      .send({ fullName: 'Driver', email: 'd@example.com', role: 'Admin', password });
    expect(driver.status).toBe(403);
  });

  it('should log in an existing user', async () => {
    const realHashed = await bcrypt.hash(password, 10);
    
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'user-1',
      fullName: 'Test User',
      email: 'test@example.com',
      password: realHashed,
      role: 'Admin'
    } as any);

    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'test@example.com',
        password: password
      });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('fullName', 'Test User');
    expect(res.body).toHaveProperty('token');
    expect(res.body).not.toHaveProperty('password');
  });

  it('requires a valid token and enforces the route role', async () => {
    prismaMock.donation.findMany.mockResolvedValue([] as any);

    const unauthenticated = await request(app).get('/api/donations');
    expect(unauthenticated.status).toBe(401);

    const doctor = await request(app)
      .get('/api/donations?userId=admin-1')
      .set(authHeader('Doctor', 'doctor-1'));
    expect(doctor.status).toBe(403);

    const admin = await request(app)
      .get('/api/donations')
      .set(authHeader('Admin', 'admin-1'));
    expect(admin.status).toBe(200);
  });

  it('rejects tokens for deactivated users in requireAuth', async () => {
    const token = issueAuthToken('deactivated-1', 'Admin');
    prismaMock.user.findUnique.mockResolvedValueOnce({ isActive: false, role: 'Admin' } as any);

    const res = await request(app)
      .get('/api/donations')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  it('should reject login with wrong password', async () => {
    const realHashed = await bcrypt.hash(password, 10);
    
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'user-1',
      password: realHashed
    } as any);

    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'test@example.com',
        password: 'wrongpassword'
      });

    expect(res.status).toBe(401);
    expect(res.body).toHaveProperty('error', 'Invalid credentials');
  });
});
