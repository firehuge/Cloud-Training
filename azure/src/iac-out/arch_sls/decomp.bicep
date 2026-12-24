@description('Azure region for all resources')
param location string = resourceGroup().location

@description('Storage account the Functions runtime uses for its own state')
param functionStorageName string = 'stfn${uniqueString(resourceGroup().id)}'

@description('Base64 PFX certificate for HTTPS listeners')
@secure()
param sslCertData string

@description('Password of the PFX certificate')
@secure()
param sslCertPassword string

resource nsg_api_appgw 'Microsoft.Network/networkSecurityGroups@2024-05-01' = {
  name: 'nsg-api-appgw'
  location: location
  properties: {
    securityRules: [
      {
        name: 'Allow-Web'
        properties: {
          priority: 100
          direction: 'Inbound'
          access: 'Allow'
          protocol: 'Tcp'
          sourcePortRange: '*'
          destinationPortRanges: [
            '80'
            '443'
          ]
          sourceAddressPrefix: 'Internet'
          destinationAddressPrefix: '*'
        }
      }
      {
        name: 'Allow-GatewayManager'
        properties: {
          priority: 110
          direction: 'Inbound'
          access: 'Allow'
          protocol: 'Tcp'
          sourcePortRange: '*'
          destinationPortRange: '65200-65535'
          sourceAddressPrefix: 'GatewayManager'
          destinationAddressPrefix: '*'
        }
      }
    ]
  }
}

resource pip_agw_api 'Microsoft.Network/publicIPAddresses@2024-05-01' = {
  name: 'pip-agw-api'
  location: location
  sku: {
    name: 'Standard'
  }
  properties: {
    publicIPAllocationMethod: 'Static'
    publicIPAddressVersion: 'IPv4'
  }
}

resource vnet_api 'Microsoft.Network/virtualNetworks@2024-05-01' = {
  name: 'vnet-api'
  location: location
  properties: {
    addressSpace: {
      addressPrefixes: [
        '10.30.0.0/16'
      ]
    }
    subnets: [
      {
        name: 'snet-appgw'
        properties: {
          addressPrefix: '10.30.0.0/24'
          networkSecurityGroup: {
            id: nsg_api_appgw.id
          }
          serviceEndpoints: [
            {
              service: 'Microsoft.Web'
            }
          ]
        }
      }
    ]
  }
}

resource id_func_save 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: 'id-func-save'
  location: location
}

resource stapiuploads 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: 'stapiuploads'
  location: location
  sku: {
    name: 'Standard_LRS'
  }
  kind: 'StorageV2'
  properties: {
    accessTier: 'Hot'
    allowBlobPublicAccess: false
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    networkAcls: {
      bypass: 'AzureServices'
      defaultAction: 'Allow'
      virtualNetworkRules: []
    }
  }
}

resource stapiuploads_default 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: stapiuploads
  name: 'default'
}

resource stapiuploads_default_uploads 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: stapiuploads_default
  name: 'uploads'
  properties: {
    publicAccess: 'None'
  }
}

resource functionStorage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: functionStorageName
  location: location
  sku: {
    name: 'Standard_LRS'
  }
  kind: 'StorageV2'
  properties: {
    allowBlobPublicAccess: false
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
  }
}

resource plan_functions 'Microsoft.Web/serverfarms@2023-12-01' = {
  name: 'plan-functions'
  location: location
  sku: {
    name: 'B1'
    tier: 'Basic'
  }
  kind: 'linux'
  properties: {
    reserved: true
  }
}

resource func_hello 'Microsoft.Web/sites@2023-12-01' = {
  name: 'func-hello'
  location: location
  kind: 'functionapp,linux'
  properties: {
    serverFarmId: plan_functions.id
    httpsOnly: true
    siteConfig: {
      linuxFxVersion: 'NODE|22'
      alwaysOn: true
      minTlsVersion: '1.2'
      ipSecurityRestrictionsDefaultAction: 'Deny'
      ipSecurityRestrictions: [
        {
          name: 'app-gateway-1'
          action: 'Allow'
          priority: 100
          vnetSubnetResourceId: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-api', 'snet-appgw')
        }
      ]
      appSettings: [
        {
          name: 'AzureWebJobsStorage'
          value: 'DefaultEndpointsProtocol=https;AccountName=${functionStorageName};AccountKey=${listKeys(functionStorage.id,'2023-05-01').keys[0].value};EndpointSuffix=${environment().suffixes.storage}'
        }
        {
          name: 'FUNCTIONS_EXTENSION_VERSION'
          value: '~4'
        }
        {
          name: 'FUNCTIONS_WORKER_RUNTIME'
          value: 'node'
        }
      ]
    }
  }
  dependsOn: [
    vnet_api
  ]
}

resource func_save 'Microsoft.Web/sites@2023-12-01' = {
  name: 'func-save'
  location: location
  kind: 'functionapp,linux'
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${id_func_save.id}': {}
    }
  }
  properties: {
    serverFarmId: plan_functions.id
    httpsOnly: true
    siteConfig: {
      linuxFxVersion: 'NODE|22'
      alwaysOn: true
      minTlsVersion: '1.2'
      ipSecurityRestrictionsDefaultAction: 'Deny'
      ipSecurityRestrictions: [
        {
          name: 'app-gateway-1'
          action: 'Allow'
          priority: 100
          vnetSubnetResourceId: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-api', 'snet-appgw')
        }
      ]
      appSettings: [
        {
          name: 'AzureWebJobsStorage'
          value: 'DefaultEndpointsProtocol=https;AccountName=${functionStorageName};AccountKey=${listKeys(functionStorage.id,'2023-05-01').keys[0].value};EndpointSuffix=${environment().suffixes.storage}'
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
          name: 'DATA_STORAGE_ACCOUNT'
          value: 'stapiuploads'
        }
        {
          name: 'DATA_CONTAINER'
          value: 'uploads'
        }
        {
          name: 'AZURE_CLIENT_ID'
          value: reference(id_func_save.id, '2023-01-31').clientId
        }
      ]
    }
  }
  dependsOn: [
    vnet_api
  ]
}

resource company_local 'Microsoft.Network/dnsZones@2018-05-01' = {
  name: 'company.local'
  location: 'global'
}

resource company_local_api 'Microsoft.Network/dnsZones/A@2018-05-01' = {
  parent: company_local
  name: 'api'
  properties: {
    TTL: 60
    targetResource: {
      id: pip_agw_api.id
    }
  }
}

resource agw_api 'Microsoft.Network/applicationGateways@2024-05-01' = {
  name: 'agw-api'
  location: location
  properties: {
    sku: {
      name: 'Standard_v2'
      tier: 'Standard_v2'
      capacity: 1
    }
    sslCertificates: [
      {
        name: 'listener-cert'
        properties: {
          data: sslCertData
          password: sslCertPassword
        }
      }
    ]
    gatewayIPConfigurations: [
      {
        name: 'gateway-ip'
        properties: {
          subnet: {
            id: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-api', 'snet-appgw')
          }
        }
      }
    ]
    frontendIPConfigurations: [
      {
        name: 'frontend-ip'
        properties: {
          publicIPAddress: {
            id: pip_agw_api.id
          }
        }
      }
    ]
    frontendPorts: [
      {
        name: 'port-443'
        properties: {
          port: 443
        }
      }
    ]
    backendAddressPools: [
      {
        name: 'pool-hello'
        properties: {
          backendAddresses: [
            {
              fqdn: reference(func_hello.id, '2023-12-01').defaultHostName
            }
          ]
        }
      }
      {
        name: 'pool-save'
        properties: {
          backendAddresses: [
            {
              fqdn: reference(func_save.id, '2023-12-01').defaultHostName
            }
          ]
        }
      }
    ]
    probes: [
      {
        name: 'pool-hello-probe'
        properties: {
          protocol: 'Https'
          pickHostNameFromBackendHttpSettings: true
          path: '/health'
          interval: 30
          timeout: 30
          unhealthyThreshold: 3
          match: {
            statusCodes: [
              '200'
            ]
          }
        }
      }
      {
        name: 'pool-save-probe'
        properties: {
          protocol: 'Https'
          pickHostNameFromBackendHttpSettings: true
          path: '/health'
          interval: 30
          timeout: 30
          unhealthyThreshold: 3
          match: {
            statusCodes: [
              '200'
            ]
          }
        }
      }
    ]
    backendHttpSettingsCollection: [
      {
        name: 'pool-hello-settings'
        properties: {
          port: 443
          protocol: 'Https'
          cookieBasedAffinity: 'Disabled'
          requestTimeout: 30
          pickHostNameFromBackendAddress: true
          probe: {
            id: resourceId('Microsoft.Network/applicationGateways/probes', 'agw-api', 'pool-hello-probe')
          }
        }
      }
      {
        name: 'pool-save-settings'
        properties: {
          port: 443
          protocol: 'Https'
          cookieBasedAffinity: 'Disabled'
          requestTimeout: 30
          pickHostNameFromBackendAddress: true
          probe: {
            id: resourceId('Microsoft.Network/applicationGateways/probes', 'agw-api', 'pool-save-probe')
          }
        }
      }
    ]
    httpListeners: [
      {
        name: 'https-443'
        properties: {
          frontendIPConfiguration: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendIPConfigurations', 'agw-api', 'frontend-ip')
          }
          frontendPort: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendPorts', 'agw-api', 'port-443')
          }
          protocol: 'Https'
          sslCertificate: {
            id: resourceId('Microsoft.Network/applicationGateways/sslCertificates', 'agw-api', 'listener-cert')
          }
        }
      }
    ]
    urlPathMaps: [
      {
        name: 'https-443-paths'
        properties: {
          defaultBackendAddressPool: {
            id: resourceId('Microsoft.Network/applicationGateways/backendAddressPools', 'agw-api', 'pool-hello')
          }
          defaultBackendHttpSettings: {
            id: resourceId(
              'Microsoft.Network/applicationGateways/backendHttpSettingsCollection',
              'agw-api',
              'pool-hello-settings'
            )
          }
          pathRules: [
            {
              name: 'path-1'
              properties: {
                paths: [
                  '/save/*'
                ]
                backendAddressPool: {
                  id: resourceId('Microsoft.Network/applicationGateways/backendAddressPools', 'agw-api', 'pool-save')
                }
                backendHttpSettings: {
                  id: resourceId(
                    'Microsoft.Network/applicationGateways/backendHttpSettingsCollection',
                    'agw-api',
                    'pool-save-settings'
                  )
                }
              }
            }
          ]
        }
      }
    ]
    requestRoutingRules: [
      {
        name: 'https-443-rule'
        properties: {
          ruleType: 'PathBasedRouting'
          priority: 100
          httpListener: {
            id: resourceId('Microsoft.Network/applicationGateways/httpListeners', 'agw-api', 'https-443')
          }
          urlPathMap: {
            id: resourceId('Microsoft.Network/applicationGateways/urlPathMaps', 'agw-api', 'https-443-paths')
          }
        }
      }
    ]
  }
  dependsOn: [
    vnet_api
  ]
}

resource Microsoft_Storage_storageAccounts_stapiuploads_Microsoft_ManagedIdentity_userAssignedIdentities_id_func_save_Microsoft_Authorization_roleDefinitions_ba92f5b4_2d11_453d_a403_e96b0029c9fe 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: stapiuploads
  name: guid(
    stapiuploads.id,
    id_func_save.id,
    subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'ba92f5b4-2d11-453d-a403-e96b0029c9fe')
  )
  properties: {
    roleDefinitionId: subscriptionResourceId(
      'Microsoft.Authorization/roleDefinitions',
      'ba92f5b4-2d11-453d-a403-e96b0029c9fe'
    )
    principalId: reference(id_func_save.id, '2023-01-31').principalId
    principalType: 'ServicePrincipal'
  }
}
