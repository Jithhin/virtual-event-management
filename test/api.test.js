const tap = require('tap');
const request = require('supertest');
const app = require('../src/app');
const { users, resetStore } = require('../src/store/memoryStore');
const { sentEmails, clearSentEmails } = require('../src/services/emailService');

tap.beforeEach(() => {
  resetStore();
  clearSentEmails();
});

tap.test('Health check endpoint returns 200', async (t) => {
  const res = await request(app).get('/');
  t.equal(res.status, 200);
  t.equal(res.body.status, 'ok');
});

tap.test('User registration and authentication flow', async (t) => {
  // Register organizer
  const orgRes = await request(app).post('/register').send({
    name: 'Alice Organizer',
    email: 'alice@example.com',
    password: 'password123',
    role: 'organizer',
  });
  t.equal(orgRes.status, 201);
  t.equal(orgRes.body.user.email, 'alice@example.com');
  t.equal(orgRes.body.user.role, 'organizer');
  t.notOk(orgRes.body.user.passwordHash, 'passwordHash should not be exposed');
  t.ok(orgRes.body.token, 'JWT token should be returned');

  // Verify bcrypt hash in memory
  t.equal(users.length, 1);
  t.not(users[0].passwordHash, 'password123', 'Password must be hashed in memory');

  // Duplicate email
  const dupRes = await request(app).post('/register').send({
    name: 'Alice Clone',
    email: 'alice@example.com',
    password: 'password123',
  });
  t.equal(dupRes.status, 409);

  // Invalid inputs
  const badEmailRes = await request(app).post('/register').send({
    name: 'Bad',
    email: 'not-an-email',
    password: 'password123',
  });
  t.equal(badEmailRes.status, 400);

  const badRoleRes = await request(app).post('/register').send({
    name: 'Bad Role',
    email: 'role@example.com',
    password: 'password123',
    role: 'superadmin',
  });
  t.equal(badRoleRes.status, 400);

  // Login success
  const loginRes = await request(app).post('/login').send({
    email: 'alice@example.com',
    password: 'password123',
  });
  t.equal(loginRes.status, 200);
  t.ok(loginRes.body.token);

  // Login failure
  const wrongPassRes = await request(app).post('/login').send({
    email: 'alice@example.com',
    password: 'wrongpassword',
  });
  t.equal(wrongPassRes.status, 401);

  // Profile access
  const profileRes = await request(app)
    .get('/profile')
    .set('Authorization', `Bearer ${loginRes.body.token}`);
  t.equal(profileRes.status, 200);
  t.equal(profileRes.body.user.email, 'alice@example.com');

  const unauthProfileRes = await request(app).get('/profile');
  t.equal(unauthProfileRes.status, 401);
});

tap.test('Event CRUD operations and role-based authorization', async (t) => {
  // Register two organizers and one attendee
  const org1 = await request(app).post('/register').send({
    name: 'Org One',
    email: 'org1@example.com',
    password: 'password123',
    role: 'organizer',
  });
  const org2 = await request(app).post('/register').send({
    name: 'Org Two',
    email: 'org2@example.com',
    password: 'password123',
    role: 'organizer',
  });
  const attendee = await request(app).post('/register').send({
    name: 'Bob Attendee',
    email: 'bob@example.com',
    password: 'password123',
    role: 'attendee',
  });

  const org1Token = org1.body.token;
  const org2Token = org2.body.token;
  const attendeeToken = attendee.body.token;

  // Unauthenticated create -> 401
  const unauthCreate = await request(app).post('/events').send({
    title: 'Node Conf',
    date: '2026-12-15',
    time: '10:00',
    description: 'Virtual Node.js conference',
  });
  t.equal(unauthCreate.status, 401);

  // Attendee create -> 403
  const attendeeCreate = await request(app)
    .post('/events')
    .set('Authorization', `Bearer ${attendeeToken}`)
    .send({
      title: 'Node Conf',
      date: '2026-12-15',
      time: '10:00',
      description: 'Virtual Node.js conference',
    });
  t.equal(attendeeCreate.status, 403);

  // Organizer creates event -> 201
  const createRes = await request(app)
    .post('/events')
    .set('Authorization', `Bearer ${org1Token}`)
    .send({
      title: 'Node.js Summit',
      date: '2026-12-15',
      time: '10:00',
      description: 'Deep dive into Node.js backend architecture',
      capacity: 2,
    });
  t.equal(createRes.status, 201);
  const eventId = createRes.body.event.id;
  t.ok(eventId);
  t.equal(createRes.body.event.title, 'Node.js Summit');

  // List & filter events
  const listRes = await request(app).get('/events?search=summit');
  t.equal(listRes.status, 200);
  t.equal(listRes.body.events.length, 1);

  const getRes = await request(app).get(`/events/${eventId}`);
  t.equal(getRes.status, 200);
  t.equal(getRes.body.event.id, eventId);

  // Another organizer cannot update -> 403
  const forbiddenUpdate = await request(app)
    .put(`/events/${eventId}`)
    .set('Authorization', `Bearer ${org2Token}`)
    .send({ title: 'Hijacked Event' });
  t.equal(forbiddenUpdate.status, 403);

  // Owning organizer can update -> 200
  const updateRes = await request(app)
    .put(`/events/${eventId}`)
    .set('Authorization', `Bearer ${org1Token}`)
    .send({ title: 'Node.js Global Summit', time: '11:00' });
  t.equal(updateRes.status, 200);
  t.equal(updateRes.body.event.title, 'Node.js Global Summit');
  t.equal(updateRes.body.event.time, '11:00');

  // Another organizer cannot delete -> 403
  const forbiddenDelete = await request(app)
    .delete(`/events/${eventId}`)
    .set('Authorization', `Bearer ${org2Token}`);
  t.equal(forbiddenDelete.status, 403);

  // Owning organizer can delete -> 200
  const deleteRes = await request(app)
    .delete(`/events/${eventId}`)
    .set('Authorization', `Bearer ${org1Token}`);
  t.equal(deleteRes.status, 200);

  const afterDelete = await request(app).get(`/events/${eventId}`);
  t.equal(afterDelete.status, 404);
});

tap.test('Participant registration, capacity, email notification, and cancellation', async (t) => {
  const org = await request(app).post('/register').send({
    name: 'Host',
    email: 'host@example.com',
    password: 'password123',
    role: 'organizer',
  });
  const att1 = await request(app).post('/register').send({
    name: 'User One',
    email: 'u1@example.com',
    password: 'password123',
    role: 'attendee',
  });
  const att2 = await request(app).post('/register').send({
    name: 'User Two',
    email: 'u2@example.com',
    password: 'password123',
    role: 'attendee',
  });

  const eventRes = await request(app)
    .post('/events')
    .set('Authorization', `Bearer ${org.body.token}`)
    .send({
      title: 'Workshop',
      date: '2026-12-20',
      time: '14:00',
      description: 'Hands-on Express workshop',
      capacity: 1,
    });
  const eventId = eventRes.body.event.id;

  // First attendee registers -> 201 + email sent
  const reg1 = await request(app)
    .post(`/events/${eventId}/register`)
    .set('Authorization', `Bearer ${att1.body.token}`);
  t.equal(reg1.status, 201);
  t.equal(reg1.body.emailSent, true);
  t.equal(sentEmails.length, 1);
  t.equal(sentEmails[0].to, 'u1@example.com');

  // Duplicate registration -> 409
  const dupReg = await request(app)
    .post(`/events/${eventId}/register`)
    .set('Authorization', `Bearer ${att1.body.token}`);
  t.equal(dupReg.status, 409);

  // Capacity reached -> 400
  const reg2 = await request(app)
    .post(`/events/${eventId}/register`)
    .set('Authorization', `Bearer ${att2.body.token}`);
  t.equal(reg2.status, 400);

  // View user's registrations
  const myRegs = await request(app)
    .get('/events/registrations')
    .set('Authorization', `Bearer ${att1.body.token}`);
  t.equal(myRegs.status, 200);
  t.equal(myRegs.body.registrations.length, 1);
  t.equal(myRegs.body.registrations[0].id, eventId);

  // Organizer views participants
  const participantsRes = await request(app)
    .get(`/events/${eventId}/participants`)
    .set('Authorization', `Bearer ${org.body.token}`);
  t.equal(participantsRes.status, 200);
  t.equal(participantsRes.body.count, 1);
  t.equal(participantsRes.body.participants[0].email, 'u1@example.com');

  // Attendee cannot view full participant list endpoint -> 403
  const forbiddenParticipants = await request(app)
    .get(`/events/${eventId}/participants`)
    .set('Authorization', `Bearer ${att1.body.token}`);
  t.equal(forbiddenParticipants.status, 403);

  // Cancel registration -> 200
  const cancelRes = await request(app)
    .delete(`/events/${eventId}/register`)
    .set('Authorization', `Bearer ${att1.body.token}`);
  t.equal(cancelRes.status, 200);

  // Now att2 can register because spot freed up
  const reg2Retry = await request(app)
    .post(`/events/${eventId}/register`)
    .set('Authorization', `Bearer ${att2.body.token}`);
  t.equal(reg2Retry.status, 201);
  t.equal(sentEmails.length, 2);
});
