import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { UsersService } from './users.service';
import { User } from './entities/user.entity';

describe('UsersService', () => {
  let service: UsersService;
  let repo: { findOne: jest.Mock; save: jest.Mock };

  const stored = (): User =>
    ({
      id: 5,
      name: 'Ana',
      surname: 'B',
      email: 'ana@example.com',
      password: 'old-hash',
      googleId: null,
      type: 'user',
      tokenVersion: 2,
    }) as unknown as User;

  const savedUser = (): User => (repo.save.mock.calls as [User][])[0][0];

  beforeEach(async () => {
    repo = {
      findOne: jest.fn(() => Promise.resolve(stored())),
      save: jest.fn((u: User) => Promise.resolve(u)),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(User), useValue: repo },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  describe('update', () => {
    it('signs out every session when an admin sets a new password', async () => {
      await service.update(5, {
        password: 'new-secret',
        confirmPassword: 'new-secret',
      });

      const saved = savedUser();
      expect(saved.tokenVersion).toBe(3);
      await expect(
        bcrypt.compare('new-secret', String(saved.password)),
      ).resolves.toBe(true);
    });

    it('keeps sessions when the password is not changed', async () => {
      const result = await service.update(5, { name: 'Nino' });

      const saved = savedUser();
      expect(saved.tokenVersion).toBe(2);
      expect(saved.password).toBe('old-hash');
      expect(result).not.toHaveProperty('password');
      expect(result).not.toHaveProperty('googleId');
    });
  });
});
