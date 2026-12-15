// Everything BuildFree needs on Azure, in one resource group. Run it with
// setup.sh (see docs/azure.md); running it again is safe and keeps the data.
//
//   App Service (Linux, B1)        runs the BuildFree container, always on, https only
//   Container registry (Basic)     keeps the BuildFree images GitHub builds
//   PostgreSQL flexible server     the database (Burstable B1ms, 32 GB, 7 days of backups)
//   Storage account                photos and job files, in a private "photos" container,
//                                  with deleted files kept 14 days
//
// The app reaches the registry and the storage with its own managed identity,
// so no registry password or storage key exists anywhere. Only Microsoft's own
// services are used, so the nonprofit Azure grant covers all of it.

@description('Azure region. West US 2 is close to San Diego.')
param location string = resourceGroup().location

@description('The web app name. It becomes https://<name>.azurewebsites.net, so it must be unique across Azure.')
param appName string = 'buildfree-${take(uniqueString(resourceGroup().id), 6)}'

@secure()
@description('Signs people\'s logins. 32+ random characters; changing it logs everyone out.')
param jwtKey string

@secure()
@description('Password for the database\'s admin user. setup.sh makes a random one.')
param dbPassword string

@description('Image tag to run. GitHub\'s deploy sets the exact version; "latest" is the newest one pushed.')
param imageTag string = 'latest'

var suffix = take(uniqueString(resourceGroup().id), 10)
var registryName = 'buildfree${suffix}'
var storageName = 'bfphotos${suffix}'
var dbServerName = 'buildfree-db-${suffix}'
var dbUser = 'buildfree'
var dbName = 'buildfree'

// Built-in Azure role ids.
var acrPullRole = '7f951dda-4ed3-4680-a7ca-43fe172d538d'
var blobDataContributorRole = 'ba92f5b4-2d11-453d-a403-e96b0029c9fe'

resource registry 'Microsoft.ContainerRegistry/registries@2023-07-01' = {
  name: registryName
  location: location
  sku: { name: 'Basic' }
  properties: {
    adminUserEnabled: false
  }
}

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: storageName
  location: location
  kind: 'StorageV2'
  sku: { name: 'Standard_LRS' }
  properties: {
    accessTier: 'Hot'
    allowBlobPublicAccess: false
    allowSharedKeyAccess: false   // only the app's managed identity gets in
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
  }
}

resource blobService 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: storage
  name: 'default'
  properties: {
    // A deleted photo or file can be brought back for 14 days.
    deleteRetentionPolicy: { enabled: true, days: 14 }
    containerDeleteRetentionPolicy: { enabled: true, days: 14 }
  }
}

resource photos 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: blobService
  name: 'photos'
  properties: { publicAccess: 'None' }
}

resource db 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: dbServerName
  location: location
  sku: { name: 'Standard_B1ms', tier: 'Burstable' }
  properties: {
    version: '16'
    administratorLogin: dbUser
    administratorLoginPassword: dbPassword
    storage: { storageSizeGB: 32, autoGrow: 'Enabled' }
    backup: { backupRetentionDays: 7, geoRedundantBackup: 'Disabled' }
    highAvailability: { mode: 'Disabled' }
    network: { publicNetworkAccess: 'Enabled' }
    authConfig: { activeDirectoryAuth: 'Disabled', passwordAuth: 'Enabled' }
  }
}

resource database 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2024-08-01' = {
  parent: db
  name: dbName
  properties: { charset: 'UTF8', collation: 'en_US.utf8' }
}

// Lets Azure services (the web app) reach the database; nothing else can.
// Connections must use SSL (the server's default).
resource dbFirewall 'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules@2024-08-01' = {
  parent: db
  name: 'AllowAzureServices'
  properties: { startIpAddress: '0.0.0.0', endIpAddress: '0.0.0.0' }
}

resource plan 'Microsoft.Web/serverfarms@2024-04-01' = {
  name: '${appName}-plan'
  location: location
  kind: 'linux'
  sku: { name: 'B1', tier: 'Basic' }
  properties: { reserved: true }
}

resource app 'Microsoft.Web/sites@2024-04-01' = {
  name: appName
  location: location
  kind: 'app,linux,container'
  identity: { type: 'SystemAssigned' }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    clientAffinityEnabled: false
    siteConfig: {
      linuxFxVersion: 'DOCKER|${registry.properties.loginServer}/buildfree:${imageTag}'
      acrUseManagedIdentityCreds: true
      alwaysOn: true
      healthCheckPath: '/api/health'
      http20Enabled: true
      minTlsVersion: '1.2'
      ftpsState: 'Disabled'
      appSettings: [
        { name: 'WEBSITES_PORT', value: '8080' }
        { name: 'WEBSITES_ENABLE_APP_SERVICE_STORAGE', value: 'false' }
        { name: 'DOCKER_REGISTRY_SERVER_URL', value: 'https://${registry.properties.loginServer}' }
        { name: 'ConnectionStrings__Default', value: 'Host=${db.properties.fullyQualifiedDomainName};Port=5432;Database=${dbName};Username=${dbUser};Password=${dbPassword};SSL Mode=Require' }
        { name: 'Jwt__Key', value: jwtKey }
        { name: 'Proxy__TrustForwardedHeaders', value: 'true' }   // App Service's front end is the only way in
        { name: 'Photos__Storage', value: 'Azure' }
        { name: 'Photos__Azure__AccountUrl', value: storage.properties.primaryEndpoints.blob }
        { name: 'Photos__Azure__Container', value: photos.name }
      ]
    }
  }
}

// The app's own logs (what it prints), kept a week, readable in the portal's Log stream.
resource appLogs 'Microsoft.Web/sites/config@2024-04-01' = {
  parent: app
  name: 'logs'
  properties: {
    applicationLogs: { fileSystem: { level: 'Information' } }
    httpLogs: { fileSystem: { enabled: true, retentionInDays: 7, retentionInMb: 35 } }
  }
}

resource appPullsImages 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: registry
  name: guid(registry.id, app.id, acrPullRole)
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', acrPullRole)
    principalId: app.identity.principalId
    principalType: 'ServicePrincipal'
  }
}

resource appUsesStorage 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: storage
  name: guid(storage.id, app.id, blobDataContributorRole)
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', blobDataContributorRole)
    principalId: app.identity.principalId
    principalType: 'ServicePrincipal'
  }
}

output appName string = app.name
output appUrl string = 'https://${app.properties.defaultHostName}'
output registryName string = registry.name
output registryServer string = registry.properties.loginServer
output dbServerName string = db.name
output storageName string = storage.name
