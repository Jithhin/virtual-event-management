# Virtual Event Management Platform API

A RESTful backend service built with Node.js and Express.js for managing virtual events, user authentication, and participant registrations using in-memory data structures.

## Features

- **User Authentication & Authorization**: Registration and login using `bcryptjs` password hashing and `jsonwebtoken` (JWT) session tokens, supporting `organizer` and `attendee` roles.
- **In-Memory Data Storage**: Users and events (including participant lists) are managed cleanly in-memory using JavaScript arrays and objects.
- **Event Management (CRUD)**: Organizers can create, update, and delete events with `title`, `date`, `time`, `description`, and optional `capacity`. Any user can browse and search events.
- **Participant Management**: Authenticated users can register for events, view their registrations, and cancel registrations. Organizers can view participant lists for their events.
- **Async Email Notifications**: Registration confirmations are sent asynchronously using `nodemailer` with `async/await` and Promises (defaults to `jsonTransport` when no SMTP server is configured).

## Project Structure

```
virtual-event-management/
├── src/
│   ├── config/index.js          # App, JWT, and email configuration
│   ├── middleware/
│   │   ├── auth.js              # JWT authentication & role authorization
│   │   └── errorHandler.js      # 404 and centralized error handlers
│   ├── routes/
│   │   ├── authRoutes.js        # /register, /login, /profile
│   │   └── eventRoutes.js       # /events CRUD & participant registration
│   ├── services/
│   │   └── emailService.js      # Async email notification service
│   ├── store/memoryStore.js     # In-memory users and events arrays
│   ├── app.js                   # Express app setup
│   └── server.js                # HTTP server entry point
├── test/
│   └── api.test.js              # Automated integration tests (tap + supertest)
├── package.json
└── README.md
```

## Getting Started

### Prerequisites

- Node.js >= 18.0.0

### Installation

```bash
npm install
```

### Running the Server

```bash
npm start
```

The API will start on `http://localhost:3000` (configurable via `PORT` environment variable).

### Running Tests

```bash
npm run test
```

## API Endpoints

### Authentication

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/register` | Public | Register a new user (`name`, `email`, `password`, optional `role`: `organizer` \| `attendee`) |
| `POST` | `/login` | Public | Authenticate user and receive a JWT token |
| `GET` | `/profile` | Authenticated | Get the current user's profile |

### Events

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/events` | Public | List all events (supports `?date=` and `?search=` query params) |
| `GET` | `/events/registrations` | Authenticated | View events the current user is registered for |
| `GET` | `/events/:id` | Public | Get details of a specific event |
| `POST` | `/events` | Organizer | Create a new event (`title`, `date`, `time`, `description`, optional `capacity`) |
| `PUT` | `/events/:id` | Owning Organizer | Update an event |
| `DELETE` | `/events/:id` | Owning Organizer | Delete an event |

### Participant Management

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/events/:id/register` | Authenticated | Register for an event and receive a confirmation email |
| `DELETE` | `/events/:id/register` | Authenticated | Cancel registration for an event |
| `GET` | `/events/:id/participants` | Owning Organizer | View the participant list for an event |

## Environment Variables (Optional)

- `PORT` — Server port (default: `3000`)
- `JWT_SECRET` — Secret key for signing JWTs
- `JWT_EXPIRES_IN` — Token expiration (default: `24h`)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` — Optional SMTP configuration for sending real emails
