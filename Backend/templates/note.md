# AGENTIC PROMPT ORDER

Following is the order to call an agentic skill to build a product/feature

- /grill-me to be on the same understanding of the product as the AI agent. 
- afterwards prepare a PRD using the /write-a-prd skill, store prd document in the "Backend/product-requirement-documents" directory
- then prepare a specification document using the /spec-doc skill. store in "Backend/spec-document" directory
- finally create issues using /spec-to-issues skill

/grill-me --> /write-a-prd --> /spec-doc --> /spec-to-issues

NOTE: if there is an existing PRD document, skip "/write-a-prd" skill strp, and reference the prd in the "/spec-doc" prompt

# Problems Encountered In This Project

1. Designing a Ledger system for other transaction types and P2P:

2. Designing an Order delivery system in a meal preorder application

3. The delivery system, how to manage vendors, dispatch riders and users to ensure swift delivery


# TODO

Adjustments
- during user address change, There should be two options, one, address suggestion as user type address in the input. or a second option that ask user to use map to get current location

- DeliveryFee should be calculated by proximity, use flat-Rate fee. for example: delivery within the same state, local government, and place should be the same. (ikotun, alimosho, Lagos). We probably create a tab

Feature Flag
- create a model for feature Flag
- integrate flow for setting featureFlag

TODO:
- create migration that add wallet for each of these types REVENUE | BASE | ESCROW

- check amount formatting in chipperCore

- inspect how we handle payment gateway timeout or connection failure and so on during a request to the payment gateway


1 Dispatch - match an order to a rider
2 Coorddination - Keep cook, rider and customer in sync in real time
3 Completion - State transition that moves money from escrow to cook, rider and service wallet
4 Failure - handling redelivery, dispute, and reversal

NOTE: For now, one person per role, one person can not have multiple role


Q:

 what if rider pickup an order, left the cook's place mark the order completed but never deliver the order to the cook ? what plan is in place to handle that ?
