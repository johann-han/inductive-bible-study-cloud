@description('Azure region for the Function App, plan, VNet, NAT gateway and storage account.')
param location string = resourceGroup().location

@description('Globally unique, lowercase Azure Function App name.')
param functionAppName string

@description('Globally unique, lowercase storage account name for the Functions host runtime.')
param storageAccountName string

@description('Dedicated IBS preview Supabase Auth project URL.')
param previewSupabaseUrl string

@secure()
@description('Anon/publishable key for the isolated IBS preview Supabase Auth project.')
param previewSupabaseAnonKey string

@secure()
@description('Password for the dedicated ibs_app_user on the isolated IBS evaluation database.')
param azureSqlPassword string

@secure()
@description('Random internal token shared only between this Function App and the Cloudflare Worker. Use at least 32 random characters.')
param workerSharedToken string

@description('Fixed Azure SQL evaluation server. Do not change to a production server.')
param azureSqlServer string = 'ibs-eval-jh-2026.database.windows.net'

@description('Fixed Azure SQL evaluation database. Do not change to a production database.')
param azureSqlDatabase string = 'ibs_sql_evaluation'

@description('Fixed Azure SQL evaluation application login.')
param azureSqlUser string = 'ibs_app_user'

@description('IBS administrator email address or comma-separated addresses.')
param adminEmails string = 'ibs-admin@woordvanlewe.co.za'

var vnetName = '\${functionAppName}-vnet'
var integrationSubnetName = 'functions-integration'
var publicIpName = '\${functionAppName}-nat-ip'
var natGatewayName = '\${functionAppName}-nat'
var planName = '\${functionAppName}-plan'
var storageConnectionString = 'DefaultEndpointsProtocol=https;AccountName=\${storageAccount.name};AccountKey=\${listKeys(storageAccount.id, storageAccount.apiVersion).keys[0].value};EndpointSuffix=\${environment().suffixes.storage}'

resource storageAccount 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: storageAccountName
  location: location
  sku: {
    name: 'Standard_LRS'
  }
  kind: 'StorageV2'
  properties: {
    supportsHttpsTrafficOnly: true
    minimumTlsVersion: 'TLS1_2'
    allowBlobPublicAccess: false
  }
}

resource publicIp 'Microsoft.Network/publicIPAddresses@2023-11-01' = {
  name: publicIpName
  location: location
  sku: {
    name: 'Standard'
  }
  properties: {
    publicIPAllocationMethod: 'Static'
    publicIPAddressVersion: 'IPv4'
  }
}

resource natGateway 'Microsoft.Network/natGateways@2023-11-01' = {
  name: natGatewayName
  location: location
  sku: {
    name: 'Standard'
  }
  properties: {
    idleTimeoutInMinutes: 10
    publicIpAddresses: [
      {
        id: publicIp.id
      }
    ]
  }
}

resource virtualNetwork 'Microsoft.Network/virtualNetworks@2023-11-01' = {
  name: vnetName
  location: location
  properties: {
    addressSpace: {
      addressPrefixes: [
        '10.42.0.0/16'
      ]
    }
    subnets: [
      {
        name: integrationSubnetName
        properties: {
          addressPrefix: '10.42.1.0/26'
          delegations: [
            {
              name: 'appServiceDelegation'
              properties: {
                serviceName: 'Microsoft.Web/serverFarms'
              }
            }
          ]
          natGateway: {
            id: natGateway.id
          }
        }
      }
    ]
  }
}

resource appServicePlan 'Microsoft.Web/serverfarms@2023-12-01' = {
  name: planName
  location: location
  kind: 'elastic'
  sku: {
    name: 'EP1'
    tier: 'ElasticPremium'
    size: 'EP1'
    family: 'EP'
    capacity: 1
  }
  properties: {
    reserved: true
  }
}

resource functionApp 'Microsoft.Web/sites@2023-12-01' = {
  name: functionAppName
  location: location
  kind: 'functionapp,linux'
  identity: {
    type: 'SystemAssigned'
  }
  properties: {
    serverFarmId: appServicePlan.id
    httpsOnly: true
    siteConfig: {
      linuxFxVersion: 'Node|22'
      alwaysOn: true
      ftpsState: 'Disabled'
      minTlsVersion: '1.2'
      appSettings: [
        {
          name: 'AzureWebJobsStorage'
          value: storageConnectionString
        }
        {
          name: 'FUNCTIONS_EXTENSION_VERSION'
          value: '~4'
        }
        {
          name: 'FUNCTIONS_WORKER_RUNTIME'
          value: 'node'
        }
        {
          name: 'WEBSITE_NODE_DEFAULT_VERSION'
          value: '~22'
        }
        {
          name: 'WEBSITE_RUN_FROM_PACKAGE'
          value: '1'
        }
        {
          name: 'WEBSITE_VNET_ROUTE_ALL'
          value: '1'
        }
        {
          name: 'IBS_PREVIEW_API_ENABLED'
          value: 'true'
        }
        {
          name: 'IBS_PREVIEW_STORAGE_PROVIDER'
          value: 'azure_sql'
        }
        {
          name: 'IBS_PREVIEW_SUPABASE_URL'
          value: previewSupabaseUrl
        }
        {
          name: 'IBS_PREVIEW_SUPABASE_ANON_KEY'
          value: previewSupabaseAnonKey
        }
        {
          name: 'IBS_PREVIEW_AZURE_SQL_SERVER'
          value: azureSqlServer
        }
        {
          name: 'IBS_PREVIEW_AZURE_SQL_DATABASE'
          value: azureSqlDatabase
        }
        {
          name: 'IBS_PREVIEW_AZURE_SQL_USER'
          value: azureSqlUser
        }
        {
          name: 'IBS_PREVIEW_AZURE_SQL_PASSWORD'
          value: azureSqlPassword
        }
        {
          name: 'IBS_PREVIEW_AZURE_SQL_PORT'
          value: '1433'
        }
        {
          name: 'IBS_ADMIN_EMAILS'
          value: adminEmails
        }
        {
          name: 'IBS_AZURE_STORAGE_API_TOKEN'
          value: workerSharedToken
        }
      ]
    }
  }
}

output functionAppName string = functionApp.name
output functionAppUrl string = 'https://\${functionApp.properties.defaultHostName}'
output apiOrigin string = 'https://\${functionApp.properties.defaultHostName}'
output natGatewayPublicIp string = publicIp.properties.ipAddress
output virtualNetworkName string = virtualNetwork.name
output integrationSubnetName string = integrationSubnetName
output integrationSubnetResourceId string = '\${virtualNetwork.id}/subnets/\${integrationSubnetName}'
