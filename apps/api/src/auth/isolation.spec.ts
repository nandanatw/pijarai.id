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
  const db = {staffAccount:{findUnique:async()=>staff},staffSession:{create:jest.fn(),findUnique:jest.fn(),updateMany:jest.fn()}};
  const service = new StaffService(db as never,{get:()=> 'https://console.example.org'} as never,{verifyPassword:async()=>true} as never);
  expect(()=>service.requireOrigin()).toThrow();
  expect(()=>service.requireOrigin('https://other.example.org')).toThrow();
  service.requireOrigin('https://console.example.org');
  const {cookie,user} = await service.login(staff.email,'password');
  expect(user).not.toHaveProperty('passwordHash');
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
