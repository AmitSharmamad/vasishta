# HubSpot

The made-up company's CRM: 15 companies (5 customers, 10 prospects), 16 contacts, 15 deals, 5 tickets and 4 notes, joined by 42 associations, with 7 properties of our own. Each line is one record, and its fields are the arguments of the call that makes it, under the CRM API version 3 and associations version 4. The load that sends them is not written yet.

## The files

| File | Call | Fields |
|---|---|---|
| `properties.jsonl` | `POST /crm/v3/properties/{objectType}` | `objectType`, `name`, `label`, `type`, `fieldType`, `groupName`, `options` |
| `companies.jsonl` | `POST /crm/v3/objects/companies` | `properties` |
| `contacts.jsonl` | `POST /crm/v3/objects/contacts` | `properties` |
| `deals.jsonl` | `POST /crm/v3/objects/deals` | `properties` |
| `tickets.jsonl` | `POST /crm/v3/objects/tickets` | `properties` |
| `notes.jsonl` | `POST /crm/v3/objects/notes` | `properties` |
| `associations.jsonl` | `PUT /crm/v4/objects/{fromObjectType}/{fromObjectId}/associations/default/{toObjectType}/{toObjectId}` | `fromObjectType`, `fromObjectId`, `toObjectType`, `toObjectId` |

Every value in `properties` is a string, as HubSpot takes them. The properties of our own come first, since companies and deals use them.

## How records point at each other

- A company's key is the company's key in `company/companies.jsonl`, and a contact's is the person's key in `company/contacts.jsonl`. Each says the same as its line there.
- An association's `fromObjectId` and `toObjectId` hold keys: the load puts in the ids HubSpot made.
- Deals sit in the default pipeline under HubSpot's own stage names: `appointmentscheduled`, `qualifiedtobuy`, `contractsent`, `closedwon`. Tickets sit in the support pipeline `0`, stage `4`, closed.
- A support ticket's number, like SUP-3381, is part of its subject, so no number is made at load that another service quotes.

## What HubSpot does not let a script set

- **Owners.** The company's people are not users of the account, so the account executive and the customer success manager are text properties, and a note starts with its writer's name.
- **Dates of activity.** Records are created when loaded; a deal's `closedate` and a note's `hs_timestamp` carry the story's dates.

## Containers

The account holds nothing else, so `clear` archives every company, contact, deal, ticket and note in it, and then the properties of our own.

## Set up the account once

1. Make a new free HubSpot account; one login can hold several.
2. In it, make a private app with read and write on companies, contacts, deals and tickets, and on the schema of companies and deals.
3. Put its access token into the keys file as `HUBSPOT_TOKEN`.

The specs in `~/ai/fas-apis` hold only HubSpot's account information, so the operation names here are from HubSpot's own documentation and are checked once HubSpot's package is built.
