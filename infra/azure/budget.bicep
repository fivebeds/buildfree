// A monthly spending alert for the BuildFree resource group. It never stops
// anything; it emails when spending passes 50%, 80% and 100% of the amount,
// and when Azure forecasts the month will go over. setup.sh runs it after
// main.bicep, and carries on with a warning if the subscription doesn't allow
// budgets.

@description('Monthly amount in US dollars. The nonprofit grant is $2,000 a year, about $166 a month.')
param amount int = 100

@description('Who gets the emails.')
param emails array

@description('First day of the current month, like 2026-12-01. setup.sh fills it in.')
param startDate string

resource budget 'Microsoft.Consumption/budgets@2023-11-01' = {
  name: 'buildfree-monthly'
  properties: {
    category: 'Cost'
    amount: amount
    timeGrain: 'Monthly'
    timePeriod: { startDate: startDate }
    notifications: {
      actual50: { enabled: true, operator: 'GreaterThan', threshold: 50, thresholdType: 'Actual', contactEmails: emails }
      actual80: { enabled: true, operator: 'GreaterThan', threshold: 80, thresholdType: 'Actual', contactEmails: emails }
      actual100: { enabled: true, operator: 'GreaterThan', threshold: 100, thresholdType: 'Actual', contactEmails: emails }
      forecast100: { enabled: true, operator: 'GreaterThan', threshold: 100, thresholdType: 'Forecasted', contactEmails: emails }
    }
  }
}
