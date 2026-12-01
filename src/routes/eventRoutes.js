const express = require('express');
const { events, generateId } = require('../store/memoryStore');
const { authenticate, authorizeRoles } = require('../middleware/auth');
const { sendRegistrationConfirmation } = require('../services/emailService');

const router = express.Router();

/**
 * Validates required fields when creating an event.
 */
function validateEventPayload({ title, date, time, description, capacity }) {
  if (!title || typeof title !== 'string' || !title.trim()) {
    return 'Event title is required.';
  }
  if (!date || typeof date !== 'string' || !date.trim()) {
    return 'Event date is required.';
  }
  if (!time || typeof time !== 'string' || !time.trim()) {
    return 'Event time is required.';
  }
  if (!description || typeof description !== 'string' || !description.trim()) {
    return 'Event description is required.';
  }
  if (capacity !== undefined && capacity !== null) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      return 'Capacity must be a positive integer.';
    }
  }
  return null;
}

/**
 * GET /events
 * Lists all events, with optional filtering by date or search keyword.
 */
router.get('/events', (req, res) => {
  const { date, search } = req.query;
  let result = events;

  if (date) {
    result = result.filter((ev) => ev.date === date);
  }
  if (search && typeof search === 'string') {
    const term = search.trim().toLowerCase();
    result = result.filter(
      (ev) =>
        ev.title.toLowerCase().includes(term) ||
        ev.description.toLowerCase().includes(term)
    );
  }

  return res.status(200).json({ events: result });
});

/**
 * GET /events/registrations
 * Lists all events the currently authenticated user is registered for.
 */
router.get('/events/registrations', authenticate, (req, res) => {
  const registeredEvents = events
    .filter((ev) => ev.participants.some((p) => p.userId === req.user.id))
    .map((ev) => {
      const registration = ev.participants.find((p) => p.userId === req.user.id);
      return {
        id: ev.id,
        title: ev.title,
        date: ev.date,
        time: ev.time,
        description: ev.description,
        organizerId: ev.organizerId,
        organizerName: ev.organizerName,
        registeredAt: registration.registeredAt,
      };
    });

  return res.status(200).json({ registrations: registeredEvents });
});

/**
 * GET /events/:id
 * Retrieves a single event by ID.
 */
router.get('/events/:id', (req, res) => {
  const event = events.find((ev) => ev.id === req.params.id);
  if (!event) {
    return res.status(404).json({ error: 'Event not found.' });
  }
  return res.status(200).json({ event });
});

/**
 * POST /events
 * Creates a new event (organizer only).
 */
router.post('/events', authenticate, authorizeRoles('organizer'), (req, res) => {
  const { title, date, time, description, capacity = null } = req.body || {};
  const validationError = validateEventPayload({ title, date, time, description, capacity });
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  const now = new Date().toISOString();
  const newEvent = {
    id: generateId(),
    title: title.trim(),
    date: date.trim(),
    time: time.trim(),
    description: description.trim(),
    capacity,
    organizerId: req.user.id,
    organizerName: req.user.name,
    participants: [],
    createdAt: now,
    updatedAt: now,
  };

  events.push(newEvent);
  return res.status(201).json({
    message: 'Event created successfully.',
    event: newEvent,
  });
});

/**
 * PUT /events/:id
 * Updates an existing event (owning organizer only).
 */
router.put('/events/:id', authenticate, authorizeRoles('organizer'), (req, res) => {
  const event = events.find((ev) => ev.id === req.params.id);
  if (!event) {
    return res.status(404).json({ error: 'Event not found.' });
  }
  if (event.organizerId !== req.user.id) {
    return res.status(403).json({ error: 'You can only update events you created.' });
  }

  const { title, date, time, description, capacity } = req.body || {};

  if (title !== undefined) {
    if (typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Event title must be a non-empty string.' });
    }
    event.title = title.trim();
  }
  if (date !== undefined) {
    if (typeof date !== 'string' || !date.trim()) {
      return res.status(400).json({ error: 'Event date must be a non-empty string.' });
    }
    event.date = date.trim();
  }
  if (time !== undefined) {
    if (typeof time !== 'string' || !time.trim()) {
      return res.status(400).json({ error: 'Event time must be a non-empty string.' });
    }
    event.time = time.trim();
  }
  if (description !== undefined) {
    if (typeof description !== 'string' || !description.trim()) {
      return res.status(400).json({ error: 'Event description must be a non-empty string.' });
    }
    event.description = description.trim();
  }
  if (capacity !== undefined) {
    if (capacity !== null && (!Number.isInteger(capacity) || capacity <= 0)) {
      return res.status(400).json({ error: 'Capacity must be a positive integer or null.' });
    }
    if (capacity !== null && capacity < event.participants.length) {
      return res.status(400).json({
        error: 'Capacity cannot be less than the current number of registered participants.',
      });
    }
    event.capacity = capacity;
  }

  event.updatedAt = new Date().toISOString();
  return res.status(200).json({
    message: 'Event updated successfully.',
    event,
  });
});

/**
 * DELETE /events/:id
 * Deletes an event (owning organizer only).
 */
router.delete('/events/:id', authenticate, authorizeRoles('organizer'), (req, res) => {
  const index = events.findIndex((ev) => ev.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: 'Event not found.' });
  }
  if (events[index].organizerId !== req.user.id) {
    return res.status(403).json({ error: 'You can only delete events you created.' });
  }

  events.splice(index, 1);
  return res.status(200).json({ message: 'Event deleted successfully.' });
});

/**
 * POST /events/:id/register
 * Registers the authenticated user for an event and sends an email confirmation.
 */
router.post('/events/:id/register', authenticate, async (req, res, next) => {
  try {
    const event = events.find((ev) => ev.id === req.params.id);
    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    const alreadyRegistered = event.participants.some((p) => p.userId === req.user.id);
    if (alreadyRegistered) {
      return res.status(409).json({ error: 'You are already registered for this event.' });
    }

    if (event.capacity !== null && event.participants.length >= event.capacity) {
      return res.status(400).json({ error: 'Event has reached maximum participant capacity.' });
    }

    const participant = {
      userId: req.user.id,
      name: req.user.name,
      email: req.user.email,
      registeredAt: new Date().toISOString(),
    };

    event.participants.push(participant);

    await sendRegistrationConfirmation({
      toEmail: req.user.email,
      userName: req.user.name,
      event,
    });

    return res.status(201).json({
      message: 'Successfully registered for the event. Confirmation email sent.',
      eventId: event.id,
      participant,
      emailSent: true,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /events/:id/register
 * Cancels the authenticated user's registration for an event.
 */
router.delete('/events/:id/register', authenticate, (req, res) => {
  const event = events.find((ev) => ev.id === req.params.id);
  if (!event) {
    return res.status(404).json({ error: 'Event not found.' });
  }

  const participantIndex = event.participants.findIndex((p) => p.userId === req.user.id);
  if (participantIndex === -1) {
    return res.status(404).json({ error: 'You are not registered for this event.' });
  }

  event.participants.splice(participantIndex, 1);
  return res.status(200).json({ message: 'Event registration cancelled successfully.' });
});

/**
 * GET /events/:id/participants
 * Lists participants for an event (owning organizer only).
 */
router.get('/events/:id/participants', authenticate, authorizeRoles('organizer'), (req, res) => {
  const event = events.find((ev) => ev.id === req.params.id);
  if (!event) {
    return res.status(404).json({ error: 'Event not found.' });
  }
  if (event.organizerId !== req.user.id) {
    return res.status(403).json({ error: 'You can only view participants for events you created.' });
  }

  return res.status(200).json({
    eventId: event.id,
    title: event.title,
    count: event.participants.length,
    participants: event.participants,
  });
});

module.exports = router;
