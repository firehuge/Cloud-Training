// FinOps Cert Prep tracks for v2.9.0: FinOps Certified Practitioner (FOCP) and FinOps Certified FOCUS Analyst (FOCUS).
// Same shape as questions.js: every option has its own explanation. Written for this app: these are not real exam questions.
// The FinOps Foundation does not publish domain weights for these exams, so the weights here are estimates that add up to 100.

export const FINOPS_EXAMS = {
  focp: { cloud: 'finops', name: 'FinOps Certified Practitioner', code: 'FOCP', questions: 50, minutes: 60, domains: [
    { id: 'understand', name: 'Understand Cloud Usage and Cost', weight: 25 }, { id: 'value', name: 'Quantify Business Value', weight: 20 },
    { id: 'optimize', name: 'Optimize Cloud Usage and Cost', weight: 30 }, { id: 'manage', name: 'Manage the FinOps Practice', weight: 25 }] },
  focus: { cloud: 'finops', name: 'FinOps Certified FOCUS Analyst', code: 'FOCUS', questions: 50, minutes: 60, domains: [
    { id: 'model', name: 'FOCUS purpose and cost columns', weight: 30 }, { id: 'classify', name: 'Charge, pricing and time classification', weight: 25 },
    { id: 'taxonomy', name: 'Resource, service and tag taxonomy', weight: 25 }, { id: 'analyze', name: 'Multi-cloud cost analysis', weight: 20 }] },
};

export function addFinOpsQuestions(q) {
  // ---------- FOCP: Understand Cloud Usage and Cost ----------
  q('focp-01', 'understand', 'finops', null, 'A company wants engineering, finance and procurement to share one way of managing cloud spending. Which description fits FinOps best?',
    [['A cultural practice and operating model that brings technology, finance and business together to get the most value from cloud spending', 'FinOps is a practice and a culture. It joins the teams that use, pay for and benefit from the cloud.']],
    [['A finance-only approval step that signs off every cloud purchase', 'FinOps shares decisions across teams. It is not a finance approval gate.'], ['A cloud vendor billing page that lists monthly invoices', 'A billing page shows charges. It is not the FinOps practice.'], ['A rule that cloud spending must go down every quarter', 'FinOps is about value and efficiency, not simply spending less.']]);
  q('focp-02', 'understand', 'finops', null, 'Which FinOps principle says that each team should own the cloud usage it creates and the cost that comes with it?',
    [['Teams need to take ownership of their cloud usage', 'This principle puts responsibility for usage and its cost with the team that creates it.']],
    [['Teams need to collaborate', 'Collaboration is a principle, but it is about working together, not about owning usage.'], ['A centralized team drives FinOps', 'A central team enables the practice. It does not move ownership of usage onto each team.'], ['Take advantage of the variable cost model of the cloud', 'That principle is about elasticity and pricing models, not ownership.']]);
  q('focp-03', 'understand', 'allocation', null, 'Finance wants to see which team caused each part of the cloud bill. Many resources have no owner tag. What should happen first?',
    [['Agree a small set of required tags, such as team and environment, and apply them consistently', 'Cost allocation starts with consistent metadata. Without it, spend cannot be tied to a team.']],
    [['Split the whole bill equally across every team', 'An equal split ignores who actually used the cloud.'], ['Turn off tagging and read the invoice total instead', 'The invoice total does not show which team caused the cost.'], ['Buy more commitment discounts before looking at tags', 'Discounts lower the price. They do not show who owns the spend.']]);
  q('focp-04', 'understand', 'allocation', null, 'A team is shown its cloud costs every month, but the cost is not moved onto the team budget. What is this called?',
    [['Showback', 'Showback reports cost to the team that used it, without charging that team internally.']],
    [['Chargeback', 'Chargeback actually allocates the cost to the team budget.'], ['Rightsizing', 'Rightsizing changes a resource to fit its workload.'], ['Amortization', 'Amortization spreads an upfront payment across the period it covers.']]);
  q('focp-05', 'understand', 'allocation', null, 'Leadership wants each business unit budget to be charged for the cloud it uses. What is this called?',
    [['Chargeback', 'Chargeback assigns the cost to the budget of the team or business unit that used it.']],
    [['Showback', 'Showback only reports the cost. It does not charge the budget.'], ['Forecasting', 'Forecasting estimates future spend. It does not assign current cost.'], ['Anomaly detection', 'Anomaly detection finds unusual spend. It does not assign cost to a budget.']]);
  q('focp-06', 'understand', 'finops', null, 'Which FinOps phase is mainly about giving teams visibility into usage, cost and allocation?',
    [['Inform', 'Inform is the phase where teams see usage, cost, allocation and efficiency.']],
    [['Optimize', 'Optimize is about improving rates and usage, after the cost is understood.'], ['Operate', 'Operate is about acting on the findings and improving the practice over time.'], ['Procure', 'Procurement is a persona, not one of the three FinOps phases.']]);

  // ---------- FOCP: Quantify Business Value ----------
  q('focp-07', 'value', 'finops', null, 'A product team wants to know the cloud cost of serving one customer, not just the monthly total. What is this measure called?',
    [['Unit economics', 'Unit economics relates cloud cost to a business unit, such as cost per customer, order or transaction.']],
    [['List price', 'List price is the public price of a service, not the cost of serving a customer.'], ['A budget alert', 'A budget alert warns when spend crosses a limit. It is not a per-customer measure.'], ['Showback', 'Showback reports cost to a team. It does not measure cost per customer.']]);
  q('focp-08', 'value', 'finops', null, 'Cloud spend rose 20% this quarter, and the number of orders rose 40%. What does this most likely show?',
    [['The cost per order went down, so the higher spend may still be good value', 'Spend grew more slowly than orders, so each order costs less cloud. Value is judged against the business result.']],
    [['The cloud is being wasted, because any increase in spend is waste', 'Higher spend is not waste when the business grew faster.'], ['The team should stop measuring orders and watch only the invoice', 'The invoice alone cannot show whether the spend created value.'], ['Commitment discounts must have expired', 'The numbers do not say anything about discounts.']]);
  q('focp-09', 'value', 'finops', null, 'Which TWO help a FinOps team judge whether cloud spending is delivering business value?',
    [['Cost per unit, such as cost per customer or per transaction', 'A unit cost shows whether spending grows in line with the business.'], ['Comparing cloud cost with the revenue or outcome it supports', 'Value is the result the spend produces, not only the amount spent.']],
    [['The number of tags that contain the word cloud', 'Tag names do not measure business value.'], ['The count of cloud accounts, with no usage data', 'Account count alone says nothing about value.']]);
  q('focp-10', 'value', 'finops', null, 'A forecast says next month will cost more than the budget. Who should use that forecast to decide whether the extra spend is worth it?',
    [['The product and engineering owners, together with finance, using the expected business outcome', 'Business value decisions are shared. The teams that own the product and the budget weigh cost against outcome.']],
    [['Only the cloud vendor account manager', 'The vendor does not own the customer budget or product outcome.'], ['Nobody, because forecasts cannot be used for decisions', 'Forecasts are meant to support decisions before the spend happens.'], ['The security team, because cost is a security control', 'Security teams protect systems. They do not decide product value.']]);
  q('focp-11', 'value', 'allocation', null, 'Why does good cost allocation matter when a company wants to measure unit economics?',
    [['Costs must be tied to the product or team that created them before a cost per unit can be trusted', 'Unit cost depends on knowing which spend belongs to which product. Poor allocation makes the unit cost wrong.']],
    [['Allocation replaces the need to count customers or orders', 'Unit economics still needs the business unit, such as customers or orders.'], ['Allocation deletes unused resources automatically', 'Allocation labels cost. It does not remove resources.'], ['Allocation is only used to print invoices', 'Allocation is used to understand and assign cost, not only to print invoices.']]);
  q('focp-12', 'value', 'finops', null, 'Leadership asks whether a new feature is worth its cloud cost. Which answer is most useful?',
    [['The expected cost per user of the feature, compared with the value those users bring', 'A unit cost next to the business outcome lets leadership judge value.']],
    [['The total company cloud bill, with no link to the feature', 'The company total does not show the cost of one feature.'], ['The list price of the largest virtual machine', 'One list price does not describe the feature or its value.'], ['The number of people who attended the last cost meeting', 'Attendance does not measure value.']]);

  // ---------- FOCP: Optimize Cloud Usage and Cost ----------
  q('focp-13', 'optimize', 'billing', null, 'A workload runs at a steady level all year and is unlikely to be turned off. Which choice usually lowers its compute cost the most?',
    [['A commitment discount, such as a Savings Plan, Reservation or committed use discount', 'Steady usage is a good fit for a commitment, which trades a promise of use for a lower rate.']],
    [['On-Demand pricing for the whole year', 'On-Demand is flexible, but it is the full price for steady usage.'], ['Leaving unused instances running so the discount applies later', 'Idle instances waste money. Discounts do not require waste.'], ['Moving the workload to the most expensive instance family', 'A more expensive family raises cost.']]);
  q('focp-14', 'optimize', 'billing', null, 'Which statement correctly matches commitment discounts to clouds?',
    [['AWS uses Reserved Instances and Savings Plans, Azure uses Reservations, Google Cloud uses committed use discounts, and OCI uses Universal Credits', 'These are the common commitment models on each cloud.']],
    [['Every cloud calls its commitment discount a Spot Instance', 'Spot or preemptible capacity is interruptible spare capacity, not a commitment.'], ['Only AWS offers any commitment discount', 'Azure, Google Cloud and OCI also offer commitment pricing.'], ['Universal Credits are an AWS storage class', 'Universal Credits are an OCI purchasing model.']]);
  q('focp-15', 'optimize', 'billing', null, 'A batch job can stop and start later without harming users. Which pricing model is usually the cheapest fit?',
    [['Spare or interruptible capacity, such as Spot Instances', 'Interruptible capacity is heavily discounted and suits work that can be stopped.']],
    [['A three-year commitment for capacity that runs only once a week', 'A commitment pays for steady use. A weekly job may not use it.'], ['The largest On-Demand instance available', 'Size and On-Demand price do not make interruptible work cheaper.'], ['Keeping idle instances warm in every Region', 'Idle capacity in many Regions adds cost.']]);
  q('focp-16', 'optimize', 'storage', 'lab2', 'Old objects are kept forever in standard storage, although nobody reads them after 90 days. What is a sensible optimization?',
    [['Add a lifecycle rule that moves old objects to a cheaper storage class or deletes them when policy allows', 'Lifecycle rules cut storage cost for data that is no longer read often.']],
    [['Copy every object into a second standard bucket', 'A second copy in standard storage increases cost.'], ['Turn off versioning and delete the bucket today', 'Deleting current data is not a lifecycle plan and may lose needed files.'], ['Buy a compute Savings Plan to lower storage cost', 'Compute commitments do not discount object storage in this way.']]);
  q('focp-17', 'optimize', 'billing', null, 'Spend jumped overnight, far above the usual pattern. What should the team use first to notice and investigate this?',
    [['Cost anomaly detection, then look at which service, account and tag caused the jump', 'Anomaly detection flags unusual spend so the team can find the cause quickly.']],
    [['A yearly budget review held next January', 'A yearly review is too late to catch an overnight jump.'], ['Deleting the billing export so the jump is not recorded', 'Deleting the data hides the problem.'], ['Buying more commitments before finding the cause', 'More commitments do not explain or stop an unexpected jump.']]);
  q('focp-18', 'optimize', 'compute', null, 'Several development servers are stopped at night in name only: they are still running and billed, with almost no CPU use. What is the best first action?',
    [['Find idle resources and stop, schedule or remove the ones that are not needed', 'Idle cleanup removes waste. Development servers can often be scheduled off outside working hours.']],
    [['Increase the size of each idle server', 'A larger idle server costs more.'], ['Move the idle servers to a commitment so the waste is discounted', 'A discount on waste still pays for unused capacity.'], ['Ignore them, because low CPU means there is no charge', 'Running instances are billed even when CPU use is low.']]);
  q('focp-19', 'optimize', 'billing', null, 'Which TWO are common ways to optimize cloud cost?',
    [['Rightsize resources so they match the workload', 'Rightsizing removes capacity the workload does not use.'], ['Use commitment discounts for steady usage', 'Commitments lower the rate for usage that will continue.']],
    [['Remove all cost tags so reports are simpler', 'Removing tags makes allocation worse and does not lower cost.'], ['Keep unattached disks because they might be useful one day, with no review', 'Unattached disks are a common source of waste and should be reviewed.']]);

  // ---------- FOCP: Manage the FinOps Practice ----------
  q('focp-20', 'manage', 'finops', null, 'Which group is a core FinOps persona?',
    [['Engineering, Finance, Procurement, Product, Leadership and the FinOps Practitioner', 'These are the core personas that work together in a FinOps practice.']],
    [['Only the cloud vendor support desk', 'Vendor support is not a core FinOps persona.'], ['Only external auditors', 'Auditors may review controls, but they are not the core FinOps personas.'], ['Only the network operations center', 'Network operations is not the set of core FinOps personas.']]);
  q('focp-21', 'manage', 'finops', null, 'Which phase focuses on setting goals, acting on optimization opportunities and improving the practice over time?',
    [['Operate', 'Operate is the phase of continuous improvement: act, measure and adjust.']],
    [['Inform', 'Inform is about visibility into usage and cost.'], ['Optimize', 'Optimize is about finding and choosing ways to improve rates and usage.'], ['Allocate', 'Allocation is an activity, not one of the three phases.']]);
  q('focp-22', 'manage', 'finops', null, 'A central FinOps team writes the tagging standard, but each product team applies tags and acts on its own waste. How does this fit the FinOps principles?',
    [['A centralized team enables the practice, and the teams that use the cloud take ownership of their usage', 'FinOps combines central enablement with ownership by the teams that create the usage.']],
    [['Only the central team may ever look at cost', 'Teams need access to their own cost so they can act.'], ['Each team should invent a different tagging standard', 'Different standards break allocation across the company.'], ['Procurement should apply every tag by hand', 'Procurement negotiates purchases. It does not own tagging of every resource.']]);
  q('focp-23', 'manage', 'finops', null, 'Which TWO are useful habits for a FinOps practice?',
    [['Share timely cost reports with the teams that can act on them', 'Accessible, timely reports let teams make decisions while they still matter.'], ['Review commitments, waste and forecasts on a regular schedule', 'A regular review keeps optimization and planning moving.']],
    [['Hide cost data from engineers so they do not change anything', 'Engineers need cost data to own their usage.'], ['Wait until the annual invoice arrives before looking at spend', 'Waiting a year is too late to correct waste.']]);
  q('focp-24', 'manage', 'finops', null, 'Procurement is negotiating a cloud commitment. What should it bring to the FinOps conversation?',
    [['Usage history and forecasts, so the commitment matches expected steady use', 'Commitments should be based on real and expected usage, which engineering and finance can help provide.']],
    [['A promise to buy the largest commitment offered, with no usage data', 'A commitment without usage data can be wasted.'], ['A plan to stop all tagging after the contract is signed', 'Tagging is still needed after a purchase.'], ['Only the marketing name of the cloud provider', 'A name does not show how much usage to commit.']]);

  // ---------- FOCUS: purpose and cost columns ----------
  q('focus-01', 'model', 'focus', null, 'What is the main purpose of the FinOps Open Cost and Usage Specification (FOCUS)?',
    [['To give cloud billing data a common set of columns and meanings, so cost from different providers can be analyzed together', 'FOCUS normalizes cost and usage data across providers.']],
    [['To replace every cloud provider invoice with one vendor bill', 'FOCUS is a data specification. It does not replace invoices.'], ['To set the prices that cloud providers may charge', 'FOCUS does not set prices.'], ['To deploy virtual machines with Terraform', 'FOCUS describes billing data. It does not deploy resources.']]);
  q('focus-02', 'model', 'focus', null, 'Which benefit does FOCUS give a team that uses AWS, Azure, Google Cloud and OCI?',
    [['One schema for cost and usage, so the same query can compare providers', 'Normalized columns let analysts compare providers without rewriting every export.']],
    [['Automatic deletion of unused resources in every cloud', 'FOCUS describes data. It does not delete resources.'], ['A single login for all four cloud consoles', 'FOCUS is not an identity service.'], ['Free commitment discounts from each provider', 'FOCUS does not change prices or discounts.']]);
  q('focus-03', 'model', 'focus', null, 'Which FOCUS column is the amount invoiced for a charge, including the effect of how the provider bills it?',
    [['BilledCost', 'BilledCost is the cost as billed, which can include upfront commitment purchases in the period they are billed.']],
    [['ListCost', 'ListCost is the cost at public list prices, before discounts.'], ['RegionId', 'RegionId identifies a region. It is not a cost.'], ['ChargePeriodStart', 'ChargePeriodStart is a time, not a cost.']]);
  q('focus-04', 'model', 'focus', null, 'A one-year reservation was paid upfront in January. Which FOCUS column spreads that payment across the months the reservation covers?',
    [['EffectiveCost', 'EffectiveCost amortizes prepaid commitments across the usage they cover, so each period shows its share.']],
    [['BilledCost', 'BilledCost shows the upfront payment in the period it was billed, not spread across later months.'], ['AvailabilityZone', 'AvailabilityZone is a location, not a cost.'], ['PricingUnit', 'PricingUnit is the unit of measure for a price, not an amortized cost.']]);
  q('focus-05', 'model', 'focus', null, 'Which FOCUS column shows cost at the public list price, before negotiated or commitment discounts?',
    [['ListCost', 'ListCost is calculated from public list prices.']],
    [['EffectiveCost', 'EffectiveCost reflects amortized cost after applicable discounts.'], ['SubAccountId', 'SubAccountId identifies an account or subscription.'], ['ServiceCategory', 'ServiceCategory groups services. It is not a price.']]);
  q('focus-06', 'model', 'focus', null, 'Which FOCUS column reflects the cost based on the contracted unit price, before commitment amortization is applied?',
    [['ContractedCost', 'ContractedCost uses the contracted price. It is distinct from list price and from amortized effective cost.']],
    [['ListCost', 'ListCost uses public list prices, not the contracted price.'], ['ResourceType', 'ResourceType describes the kind of resource.'], ['BillingPeriodEnd', 'BillingPeriodEnd is the end of a billing period.']]);
  q('focus-07', 'model', 'focus', null, 'Why can BilledCost and EffectiveCost differ in the month a prepaid commitment is purchased?',
    [['BilledCost can include the upfront payment then, while EffectiveCost spreads that payment over the commitment term', 'Amortization is why the billed amount and the effective amount differ.']],
    [['The two columns are always identical in every row', 'They differ when charges are prepaid or amortized.'], ['EffectiveCost is a region name', 'EffectiveCost is a cost column.'], ['BilledCost stores resource tags', 'Tags are stored in the Tags column.']]);

  // ---------- FOCUS: charge, pricing and time ----------
  q('focus-08', 'classify', 'focus', null, 'Which FOCUS column classifies a row as usage, purchase, tax, credit or adjustment?',
    [['ChargeCategory', 'ChargeCategory describes the type of charge.']],
    [['PricingCategory', 'PricingCategory describes the pricing model, such as committed or dynamic.'], ['ServiceName', 'ServiceName is the name of the service.'], ['RegionId', 'RegionId identifies the region.']]);
  q('focus-09', 'classify', 'focus', null, 'A correction reverses a charge from an earlier invoice. Which FOCUS column marks that the row is a correction?',
    [['ChargeClass', 'ChargeClass indicates whether a charge is a correction.']],
    [['ChargeCategory', 'ChargeCategory says what kind of charge it is, such as usage or tax, not that it is a correction.'], ['PricingUnit', 'PricingUnit is the unit a price is measured in.'], ['ResourceId', 'ResourceId identifies a resource.']]);
  q('focus-10', 'classify', 'focus', null, 'Which FOCUS column tells you whether usage was priced as standard, committed, dynamic or another pricing model?',
    [['PricingCategory', 'PricingCategory classifies the pricing model used for the charge.']],
    [['ChargeCategory', 'ChargeCategory classifies the kind of charge, not the pricing model.'], ['ServiceCategory', 'ServiceCategory groups services by function.'], ['Tags', 'Tags hold resource metadata.']]);
  q('focus-11', 'classify', 'focus', null, 'Which FOCUS column names the unit used to measure the price, such as hours or gigabytes?',
    [['PricingUnit', 'PricingUnit is the unit of measure for the price.']],
    [['PricingCategory', 'PricingCategory is the pricing model, not the unit.'], ['ChargeClass', 'ChargeClass marks corrections.'], ['AvailabilityZone', 'AvailabilityZone is a location.']]);
  q('focus-12', 'classify', 'focus', null, 'Which pair of FOCUS columns marks the start and end of the invoice period?',
    [['BillingPeriodStart and BillingPeriodEnd', 'These columns bound the billing period of the invoice.']],
    [['ChargePeriodStart and ChargePeriodEnd', 'These bound the period of one charge, which can be shorter than the invoice period.'], ['RegionId and AvailabilityZone', 'These are locations, not time windows.'], ['ListCost and BilledCost', 'These are cost columns, not time windows.']]);
  q('focus-13', 'classify', 'focus', null, 'An analyst wants the hours during which a specific charge was incurred, which may be inside a monthly invoice. Which columns apply?',
    [['ChargePeriodStart and ChargePeriodEnd', 'The charge period is the time window of the individual charge.']],
    [['BillingPeriodStart and BillingPeriodEnd', 'The billing period is the invoice window, not necessarily the window of one charge.'], ['ContractedCost and ListCost', 'These are costs, not times.'], ['SubAccountId and ResourceId', 'These identify accounts and resources.']]);

  // ---------- FOCUS: taxonomy and tags ----------
  q('focus-14', 'taxonomy', 'focus', null, 'Which FOCUS column groups services into broad functions such as Compute, Storage or Databases?',
    [['ServiceCategory', 'ServiceCategory is the high-level grouping of services.']],
    [['ServiceName', 'ServiceName is the provider name of one service, not the broad group.'], ['ChargeClass', 'ChargeClass marks corrections.'], ['PricingUnit', 'PricingUnit is a unit of measure.']]);
  q('focus-15', 'taxonomy', 'focus', null, 'Which FOCUS column holds the provider-specific name of the service that produced the charge?',
    [['ServiceName', 'ServiceName is the display name of the service.']],
    [['ServiceCategory', 'ServiceCategory is the broader group, not the specific service name.'], ['ResourceType', 'ResourceType is the kind of resource, not the service name.'], ['ChargeCategory', 'ChargeCategory is the kind of charge.']]);
  q('focus-16', 'taxonomy', 'focus', null, 'Which FOCUS column identifies the specific resource that incurred the charge?',
    [['ResourceId', 'ResourceId is the identifier of the resource.']],
    [['ResourceType', 'ResourceType says what kind of resource it is, not which one.'], ['SubAccountId', 'SubAccountId identifies the account or subscription.'], ['RegionId', 'RegionId identifies the region.']]);
  q('focus-17', 'taxonomy', 'focus', null, 'Which FOCUS column identifies the account, subscription or project that the charge belongs to?',
    [['SubAccountId', 'SubAccountId is the normalized identifier for the account, subscription or project under the billing account.']],
    [['AvailabilityZone', 'AvailabilityZone is a location inside a region.'], ['PricingCategory', 'PricingCategory is a pricing model.'], ['ListCost', 'ListCost is a cost at list price.']]);
  q('focus-18', 'taxonomy', 'focus', null, 'Which TWO FOCUS columns describe where a resource ran?',
    [['RegionId', 'RegionId identifies the region.'], ['AvailabilityZone', 'AvailabilityZone identifies the zone inside a region.']],
    [['BilledCost', 'BilledCost is a cost, not a location.'], ['ChargeClass', 'ChargeClass marks corrections, not locations.']]);
  q('focus-19', 'taxonomy', 'allocation', null, 'AWS CUR, Azure Cost Exports, the GCP BigQuery billing export and OCI cost reports store tags differently. What does FOCUS do with them?',
    [['It normalizes tags into the Tags column, so tag keys and values can be queried in one way', 'FOCUS puts provider tag data into a common Tags column.']],
    [['It deletes all tags because providers disagree', 'FOCUS keeps tags and normalizes them.'], ['It stores tags only in the ListCost column', 'ListCost is a cost, not a tag store.'], ['It requires every provider to rename its console', 'FOCUS is about billing data, not console names.']]);

  // ---------- FOCUS: multi-cloud analysis ----------
  q('focus-20', 'analyze', 'focus', null, 'A team wants the amortized cost of compute across all clouds for last month. Which approach fits FOCUS?',
    [['Sum EffectiveCost where ServiceCategory is Compute and the charge period is in last month', 'EffectiveCost is the amortized cost, and ServiceCategory groups compute across providers.']],
    [['Sum ListCost and ignore the service category', 'ListCost is before discounts and does not isolate compute.'], ['Count ResourceId values and ignore cost columns', 'A count of resources is not a cost.'], ['Sum BilledCost only for tax rows', 'Tax rows are not the amortized compute cost.']]);
  q('focus-21', 'analyze', 'focus', null, 'Which SQL-style query best compares amortized cost by provider for one billing month?',
    [['SELECT ProviderName, SUM(EffectiveCost) FROM costs WHERE BillingPeriodStart = ... GROUP BY ProviderName', 'Grouping amortized EffectiveCost by provider compares clouds for that period.']],
    [['SELECT RegionId FROM costs', 'This returns regions and no cost.'], ['DELETE FROM costs WHERE EffectiveCost > 0', 'Deleting rows is not an analysis.'], ['SELECT Tags FROM costs ORDER BY ResourceId', 'This lists tags and does not sum cost by provider.']]);
  q('focus-22', 'analyze', 'allocation', null, 'Finance wants amortized cost by the team tag, across providers. What should the query use?',
    [['The normalized Tags column, grouped by the team key, summing EffectiveCost', 'FOCUS Tags make the team key comparable across providers, and EffectiveCost is amortized.']],
    [['Only the AWS tag column names, applied unchanged to Azure and OCI files', 'Provider tag formats differ. That is why FOCUS normalizes Tags.'], ['ListCost grouped by AvailabilityZone', 'Zone and list price do not give amortized cost by team.'], ['A count of invoices with no tag filter', 'Invoice count is not cost by team.']]);
  q('focus-23', 'analyze', 'focus', null, 'Why should an analyst filter out or separate purchase rows when studying day-to-day usage cost?',
    [['A commitment purchase can put a large upfront amount into BilledCost on one day, which hides the usage pattern', 'Purchase rows can spike billed cost. Usage analysis often uses amortized cost or separates purchases.']],
    [['Purchase rows never appear in billing data', 'Commitment purchases do appear as charges.'], ['Purchase rows contain only region names', 'Purchase rows are charges, not region names.'], ['Usage cost is stored only in ResourceType', 'ResourceType is not a cost.']]);
  q('focus-24', 'analyze', 'focus', null, 'Which TWO checks help before trusting a multi-cloud FOCUS cost comparison?',
    [['Confirm that the same cost column, such as EffectiveCost, is used for every provider', 'Mixing BilledCost for one cloud and EffectiveCost for another makes the comparison unfair.'], ['Confirm that the same time window is used for every provider', 'Different periods would compare different amounts of usage.']],
    [['Drop every row that has a tag', 'Tags are useful for allocation and should not be dropped blindly.'], ['Compare list prices from one cloud with taxes from another', 'Different kinds of amounts are not a fair comparison.']]);
}
