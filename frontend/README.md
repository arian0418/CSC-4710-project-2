# Frontend - Arian Azad

Requires Node.js 24+ and Timo's configured backend running on port 5050.

In a separate PowerShell terminal from the repository root:

```powershell
cd frontend
npm.cmd start
```

Open http://localhost:5173 (not 127.0.0.1:5173, because the backend's default CORS origin is localhost). No frontend dependencies are required.

Run helper tests with `npm.cmd test` on Windows (or `npm test` on other platforms) from frontend. Use the contractor and seeded client credentials configured by the backend. All payments are simulated.

## Integration verification checklist

- Register a new client, sign in, sign out, verify role-specific navigation.
- As Anna add/edit/retire a product; verify client catalog.
- As client submit multiple rooms using both measurement modes, attach photos, inspect saved project.
- As Anna quote all rooms with waste, labor and charges; as client counter; as Anna revise; as client accept. Check quote history.
- Exercise rejection and cancellation on separate requests.
- Start and complete an order with actual quantities and installed areas; issue a bill; dispute, reply, revise, pay; inspect history.
- Run all ten reports, select month for sales, and verify meaningful before/after results using website changes.
- Check invalid inputs, expired session, server unavailable, mobile layout and keyboard navigation.

Backend files and database scripts are owned by Timo and were not modified by this frontend implementation. See the root README for database setup, test accounts, and submission requirements.
