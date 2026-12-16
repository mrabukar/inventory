# Discounts on sales

Design for review, 16 December 2026. Nothing has been built yet.

## The problem

Every sale is priced from the product. Customers bargain, and there is no way to record what was actually agreed.

## What we are adding

1. **A discount while selling**, on one item, on the whole sale, or both.
2. **A discount after the sale**, on money a customer still owes.

## Who gets it

| Seller | Discounts? |
|---|---|
| Direct-sales organization (no stores, no credit branches) | Yes, given by the admin |
| Credit branch of a credit organization | Yes, given by the branch manager |
| Store organization | No change |

A credit organization makes no sales of its own, so this applies to its branches' sales.

## The one rule

**A sale can never go below cost.** The server enforces this, not only the screen.

| Seller | List price | Cost (the floor) |
|---|---|---|
| Direct sales | The product's selling price | The product's average cost |
| Credit branch | The branch's own selling price | What the branch paid for the stock |

Both are taken at the moment of the sale.

## 1. Discount while selling

| Discount on | Typed as | Meaning |
|---|---|---|
| One item | $ for the line | $18 off the whole line |
| One item | $ each | $3 off every unit |
| One item | % | A percentage of that line |
| The whole sale | $ | An amount off the total |
| The whole sale | % | A percentage of the total, after item discounts |

With only one item on the sale, the whole-sale discount is hidden, because it would do the same as the item discount.

### Example

The stand costs you $28 and the charger $6.

| Item | Qty × price | Item discount | Line total |
|---|---|---|---|
| Display stand | 6 × $33 | 10% (-$19.80) | $178.20 |
| Charger | 2 × $10 | none | $20.00 |
| **Subtotal** | | | **$198.20** |
| Sale discount | | | -$8.20 |
| **Total** | | | **$190.00** |

The most that can be taken off the whole sale here is **$18.20**, which brings it down to cost ($180).

### How a whole-sale discount is shared

It is split between the items by their value, so profit per product stays correct.

| Item | Share of the $8.20 | Final line | Cost |
|---|---|---|---|
| Display stand | $7.37 | $170.83 | $168.00 |
| Charger | $0.83 | $19.17 | $12.00 |

If one item reaches its cost, the rest of the discount moves to the other items.

### When a discount is too big

The sale cannot be saved, and the screen says what is allowed, for example: "The most you can take off this item is $30 (15%)."

A product whose cost is equal to or above its selling price cannot be discounted.

## 2. Discount after the sale

An **Add discount** action on an unpaid or partly paid invoice, in $ or %, with a required reason.

### Example

Ahmed buys 6 stands for $198, pays $100 and owes $98. Later he asks to pay only $80.

| On the invoice | Before | After |
|---|---|---|
| Subtotal | $198 | $198 |
| Discount | none | -$18 |
| Paid | $100 | $100 |
| Balance due | $98 | $80 |

### Limits

- No more than the customer still owes.
- No more than the room left above cost. In this example that is $30.
- A percentage here means a percentage of the **balance due**. 10% of $98 is $9.80.
- A fully paid invoice cannot be discounted. That would be a refund, which is a different thing.

### Removing one entered by mistake

An after-sale discount can be removed with a reason, in the same way a payment is reversed. The record stays, marked as removed, and the customer owes the amount again.

## 3. Credit branches

### A discount while selling

The branch manager gives it when submitting the sale. The sale waits for approval as it does today.

- The admin sees the list price, the discount and the total on the approval screen, then approves or rejects the whole sale.
- The invoice is made at approval, showing the discount.
- A rejected sale returns the stock, as today.
- The amount paid at the counter cannot exceed the discounted total.

### A discount after the sale

The branch manager adds it on their own customer's invoice. The admin can see it but cannot add or remove it, the same split as for payments.

**It waits for the admin's approval.** Until approved, the customer's balance does not change. Without this, a manager could get a full-price sale approved and then discount it with nobody checking.

- Waiting discounts appear on the **Sale approvals** page, in their own list, with the invoice, customer, amount and reason.
- The admin approves or rejects. A rejection needs a reason, which the branch manager sees.
- An invoice can have only one discount waiting at a time.
- If the customer pays in the meantime and now owes less than the discount, it cannot be approved. The manager submits a smaller one.

### What does not change

What the branch owes you stays the same. A discount comes out of the branch's own profit, not out of its debt to the organization.

## What the customer sees

The invoice shows the list price, the discounts and the total. **Cost is never shown.**

| Item | Qty | Price | Discount | Amount |
|---|---|---|---|---|
| Display stand | 6 | $33 | -$19.80 | $178.20 |
| Charger | 2 | $10 | none | $20.00 |

Subtotal $198.20, discount -$8.20, **total $190.00**.

The customer statement shows an after-sale discount on its own line, dated the day it was given.

## Effect on your numbers

| Where | What happens |
|---|---|
| Revenue and profit | Use the discounted amounts |
| Outstanding balances | Go down by the discount |
| Stock | No change |
| Audit log | Records who gave each discount, how much and why |

**An after-sale discount counts in the month of the original sale.** A discount given in December on a November sale lowers November's revenue and profit.

## Corrections

The discount follows the quantity. If 6 stands with $19.80 off are corrected to 4, the discount becomes $13.20 and the line total $118.80. A share of a whole-sale or after-sale discount shrinks the same way.

## Who can do it

| Action | Direct sales | Credit branch |
|---|---|---|
| Discount while selling | Admin | Branch manager, approved with the sale |
| Discount after the sale | Admin, takes effect at once | Branch manager, takes effect once the admin approves |
| Remove an after-sale discount | Admin | Branch manager |

Limited users can see discounts but cannot give, approve or remove them.

## What this needs

- A database migration, which you run before deploying the API.
- Changes to the sale screen, sale details, sale approvals, invoices, corrections, customer statements and the server's price checks.

It is built in two steps, so you can try the first before the second: discount while selling, then discount after the sale.

## Not included

- A "discounts given" card on the dashboard.
- A maximum discount other than cost.
- Refunds on invoices already paid.

## Please check these

These are choices I made for you. Change any that are wrong.

1. An after-sale discount counts in the month of the original sale, not the day it is given.
2. A percentage after the sale means a percentage of the balance due, not of the whole invoice.
3. An after-sale discount can be removed if it was a mistake.

Already decided: a credit branch's after-sale discount needs the admin's approval.
