# Relational design

[Schema DDL](schema.sql) defines all columns, types, checks and keys. In this diagram double bars mean exactly one, a circle means optional and a crow's foot means many. The diagram shows business cardinalities after each API transaction commits.

```mermaid
erDiagram
    users ||--o{ sessions : authenticates
    users ||--o{ projects : requests
    projects ||--|{ rooms : contains
    products ||--o{ rooms : requested
    projects ||--o{ photos : "up to five"
    projects ||--o{ quotes : receives
    quotes ||--|{ materials : estimates
    rooms ||--o{ materials : priced
    products ||--o{ materials : offered
    quotes ||--o{ charges : itemizes
    users ||--o{ negotiations : writes
    projects ||--o{ negotiations : records
    quotes o|--o{ negotiations : concerns
    projects ||--o| orders : becomes
    quotes ||--o| orders : accepted
    materials ||--o| installations : measures
    orders ||--o| bills : incurs
    bills ||--|{ bill_versions : revises
    bill_versions ||--o{ bill_messages : discusses
    users ||--o{ bill_messages : writes
    bills ||--o| payments : settles
    bill_versions ||--o| payments : pays

    users {
      int id PK
      string email UK
      string role
    }
    sessions {
      binary digest PK
      int user_id FK
    }
    products {
      int id PK
      decimal unit_price
      string unit
    }
    projects {
      int id PK
      int client_id FK
      string status
    }
    rooms {
      int id PK
      int project_id FK
      int product_id FK
      decimal area
    }
    photos {
      int id PK
      int project_id FK
      int slot
    }
    quotes {
      int id PK
      int project_id FK
      decimal labor
    }
    materials {
      int id PK
      int quote_id FK
      int room_id FK
      int product_id FK
      decimal quantity
      decimal unit_price
    }
    charges {
      int id PK
      int quote_id FK
      decimal amount
    }
    negotiations {
      int id PK
      int project_id FK
      int quote_id FK
      int author_id FK
      string action
    }
    orders {
      int id PK
      int project_id FK,UK
      int quote_id FK,UK
      string status
    }
    installations {
      int material_id PK,FK
      decimal actual_quantity
      decimal installed_area
    }
    bills {
      int id PK
      int order_id FK,UK
    }
    bill_versions {
      int id PK
      int bill_id FK
      decimal amount
    }
    bill_messages {
      int id PK
      int version_id FK
      int author_id FK
    }
    payments {
      int bill_id PK,FK
      int version_id FK
      datetime paid_at
    }
```

## Assumptions and constraints

- Anna is the sole contractor. Registration always creates a client. Client details, submitted rooms and service addresses stay fixed. Requests contain 1–100 areas. A project may include five JPEG or PNG images of up to 2 MiB each. Unique project/slot pairs enforce the photo limit.
- A quote covers each room exactly once. Anna may substitute a product during negotiation. Each line freezes the catalog attributes and unit price. Quantities include waste. Square feet round to hundredths, boxes and pieces round up using their square-foot coverage. Labor is a single amount. Other positive or negative charges are labeled individually. The quote_totals view derives prices from these immutable rows.
- The API locks the project row during each change. It checks room membership, the current quote or bill version, roles and state transitions inside the transaction. A new quote follows an initial request or a counterproposal. All previous proposals and responses remain readable. One project can produce one order, including when that order is later canceled.
- The accepted quote supplies the agreement's price, schedule and material quantities. Installation records track actual selling units separately from installed square feet to avoid counting waste as installed flooring. Completion requires actuals for every accepted line.
- Each bill has one original issue time, even after revision. Each version contains the full amount due and an explanation. A dispute stays visible until a revision or payment. A payment references the exact settled version. No partial payments are modeled.
- Reports use UTC. Sales use acceptance time. Largest projects use actual installed area and latest bill amount, falling back to the accepted quote. Overruns aggregate matching products per project before applying the 10% threshold. An unpaid bill becomes overdue strictly after seven days. A payment after day seven through day fourteen excludes the client from problem customers. Excellent customers must have at least one bill and pay all bills within 24 hours.
