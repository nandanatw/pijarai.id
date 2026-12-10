import { StaffService } from './staff.service';
import { AuthService } from './auth.service';
import { GatewayService } from '../gateway/gateway.service';
import { createHash } from 'node:crypto';

const legacy = {id:'legacy',role:'ADMIN',status:'ACTIVE',passwordHash:'old'};

it('rejects legacy customer password, JWT and gateway credentials', async () => {
  const db = {customer:{findUnique:async()=>legacy},apiKey:{findUnique:async()=>({customer:legacy})}};
  const auth = new AuthService(db as never,{verifyAsync:async()=>({sub:'legacy'})} as never,{get:jest.fn()} as never);
  await expect(auth.validateCredentials('legacy','password')).rejects.toThrow();
  await expect(auth.verifyAccessToken('valid')).rejects.toThrow();
  const gateway = Object.assign(Object.create(GatewayService.prototype),{prisma:db});
  await expect(gateway.authenticate('key')).rejects.toThrow('Account suspended');
  await expect(gateway.authenticateSession(legacy)).rejects.toThrow('Account suspended');
});

it('requires exact origin and stores only a digest of the revocable staff cookie',async()=>{
  const staff = {id:'staff',email:'staff@example.org',name:'Staff',enabled:true,passwordHash:'hash'};
  const db = {staffAccount:{findUnique:async()=>staff},staffSession:{create:jest.fn(),findUnique:jest.fn(),updateMany:jest.fn()},auditLog:{create:jest.fn()}};
  const limiter = {checkStaff:jest.fn().mockResolvedValue({locked:false,retryAfter:0,remainingBeforeLock:5}),recordStaffSuccess:jest.fn(),recordStaffFailure:jest.fn()};
  const service = new StaffService(db as never,{get:()=> 'https://console.example.org'} as never,{verifyPassword:async()=>true} as never,limiter as never);
  expect(()=>service.requireOrigin()).toThrow();
  expect(()=>service.requireOrigin('https://other.example.org')).toThrow();
  service.requireOrigin('https://console.example.org');
  // A host rename window accepts exactly two origins, never a lookalike.
  const legacyWindow = new StaffService(db as never,{get:(key:string)=> key === 'STAFF_CONSOLE_ORIGIN' ? 'https://dashboard.example.org' : 'https://console.example.org'} as never,{verifyPassword:async()=>true} as never,limiter as never);
  legacyWindow.requireOrigin('https://dashboard.example.org');
  legacyWindow.requireOrigin('https://console.example.org');
  expect(()=>legacyWindow.requireOrigin('https://dashboard.example.org.evil.test')).toThrow();
  expect(()=>legacyWindow.requireOrigin('http://console.example.org')).toThrow();
  const {cookie,user} = await service.login(staff.email,'password','192.0.2.1');
  expect(user).not.toHaveProperty('passwordHash');
  expect(user).toMatchObject({staffRole:'staff',permissions:[]});
  expect(cookie).toMatch(/^__Host-pijar_staff=[\w-]{43}; Path=\/; Max-Age=28800; HttpOnly; Secure; SameSite=Strict$/);
  const header = cookie.split(';')[0]!;
  const tokenHash = createHash('sha256').update(header.split('=')[1]!).digest('hex');
  expect(db.staffSession.create.mock.calls[0]![0].data.tokenHash).toBe(tokenHash);
  const session = {staff,expiresAt:new Date(Date.now()+60000),revokedAt:null};
  db.staffSession.findUnique.mockResolvedValue(session);
  expect(await service.authenticate(header)).toEqual(user);
  expect(await service.logout(header)).toContain('Max-Age=0');
  expect(db.staffSession.updateMany).toHaveBeenCalledWith({where:{tokenHash,revokedAt:null},data:{revokedAt:expect.any(Date)}});
  for (const invalid of [{...session,revokedAt:new Date()},{...session,expiresAt:new Date(0)},{...session,staff:{...staff,enabled:false}}]) {
    db.staffSession.findUnique.mockResolvedValue(invalid);
    await expect(service.authenticate(header)).rejects.toThrow();
  }
});

it('marks the bootstrap owner staff with all permissions so it can bypass the gate',async()=>{
  const staff = {id:'owner',email:'owner@example.org',name:'Owner',enabled:true,passwordHash:'hash',role:'owner',permissions:['finance.mutate']};
  const db = {staffAccount:{findUnique:async()=>staff},staffSession:{create:jest.fn()},auditLog:{create:jest.fn()}};
  const limiter = {checkStaff:jest.fn().mockResolvedValue({locked:false,retryAfter:0,remainingBeforeLock:5}),recordStaffSuccess:jest.fn(),recordStaffFailure:jest.fn()};
  const service = new StaffService(db as never,{get:jest.fn()} as never,{verifyPassword:async()=>true} as never,limiter as never);
  const {user} = await service.login(staff.email,'password','192.0.2.2');
  expect(user).toMatchObject({staffRole:'owner',permissions:['finance.mutate']});
});

it('locks repeated staff login failures by normalized email and IP, then resets after success',async()=>{
  const staff = {id:'staff',email:'staff@example.org',name:'Staff',enabled:true,passwordHash:'hash'};
  const db = {staffAccount:{findUnique:jest.fn().mockResolvedValue(staff)},staffSession:{create:jest.fn()},auditLog:{create:jest.fn()}};
  const limiter = {
    checkStaff:jest.fn().mockResolvedValueOnce({locked:false,retryAfter:0,remainingBeforeLock:2}).mockResolvedValueOnce({locked:true,retryAfter:600,remainingBeforeLock:0}),
    recordStaffFailure:jest.fn().mockResolvedValue({locked:false,retryAfter:0,remainingBeforeLock:1}),
    recordStaffSuccess:jest.fn(),
  };
  const passwords = {verifyPassword:jest.fn().mockResolvedValue(false)};
  const service = new StaffService(db as never,{get:jest.fn()} as never,passwords as never,limiter as never);

  await expect(service.login(' STAFF@example.org ','bad','192.0.2.8')).rejects.toThrow('Invalid credentials');
  expect(limiter.checkStaff).toHaveBeenCalledWith('staff@example.org','192.0.2.8');
  expect(limiter.recordStaffFailure).toHaveBeenCalledWith('staff@example.org','192.0.2.8');
  await expect(service.login('staff@example.org','bad','192.0.2.8')).rejects.toThrow('Invalid credentials');
  expect(passwords.verifyPassword).toHaveBeenCalledTimes(1);

  const successLimiter = {
    checkStaff:jest.fn().mockResolvedValue({locked:false,retryAfter:0,remainingBeforeLock:5}),
    recordStaffSuccess:jest.fn(),
    recordStaffFailure:jest.fn(),
  };
  const successService = new StaffService(db as never,{get:jest.fn()} as never,{verifyPassword:jest.fn().mockResolvedValue(true)} as never,successLimiter as never);
  await successService.login('staff@example.org','correct','192.0.2.8');
  expect(successLimiter.recordStaffSuccess).toHaveBeenCalledWith('staff@example.org','192.0.2.8');
});

it('revokes all other active sessions without revoking the current cookie',async()=>{
  const updateMany = jest.fn().mockResolvedValue({count:2});
  const db = {staffSession:{updateMany},auditLog:{create:jest.fn()}};
  const service = new StaffService(db as never,{get:jest.fn()} as never,{} as never,{} as never);
  const token = 'a'.repeat(43);
  await service.revokeOtherSessions('staff-1',`${'__Host-pijar_staff'}=${token}`);
  expect(updateMany).toHaveBeenCalledWith({
    where:{staffId:'staff-1',tokenHash:{not:createHash('sha256').update(token).digest('hex')},revokedAt:null},
    data:{revokedAt:expect.any(Date)},
  });
});

it('lists active sessions without exposing token hashes',async()=>{
  const header = `${'__Host-pijar_staff'}=${'b'.repeat(43)}`;
  const currentHash = createHash('sha256').update('b'.repeat(43)).digest('hex');
  const db = {staffSession:{
    findUnique:jest.fn().mockResolvedValue({staffId:'staff-1',tokenHash:currentHash,expiresAt:new Date(Date.now()+60000),revokedAt:null,staff:{enabled:true}}),
    findMany:jest.fn().mockResolvedValue([{tokenHash:currentHash,createdAt:new Date(),expiresAt:new Date(Date.now()+60000)}]),
  }};
  const service = new StaffService(db as never,{get:jest.fn()} as never,{} as never,{} as never);
  const sessions = await service.listSessions(header);
  expect(sessions).toHaveLength(1);
  expect(sessions[0]).toMatchObject({current:true});
  expect(sessions[0]).not.toHaveProperty('tokenHash');
});

it('cleans up expired sessions',async()=>{
  const deleteMany = jest.fn().mockResolvedValue({count:3});
  const service = new StaffService({staffSession:{deleteMany}} as never,{get:jest.fn()} as never,{} as never,{} as never);
  expect(await service.cleanupExpiredSessions()).toEqual({count:3});
  expect(deleteMany).toHaveBeenCalledWith({where:{expiresAt:{lt:expect.any(Date)}}});
});
