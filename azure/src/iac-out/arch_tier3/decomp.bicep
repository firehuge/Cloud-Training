@description('Azure region for all resources')
param location string = resourceGroup().location

@description('Base64 PFX certificate for HTTPS listeners')
@secure()
param sslCertData string

@description('Password of the PFX certificate')
@secure()
param sslCertPassword string

@description('Admin user on the VMs')
param adminUsername string = 'azureuser'

@description('SSH public key for the VMs')
param sshPublicKey string

resource nsg_shop_appgw 'Microsoft.Network/networkSecurityGroups@2024-05-01' = {
  name: 'nsg-shop-appgw'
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

resource nsg_shop_web 'Microsoft.Network/networkSecurityGroups@2024-05-01' = {
  name: 'nsg-shop-web'
  location: location
  properties: {
    securityRules: [
      {
        name: 'Allow-AppGw-8080'
        properties: {
          priority: 100
          direction: 'Inbound'
          access: 'Allow'
          protocol: 'Tcp'
          sourcePortRange: '*'
          destinationPortRange: '8080'
          sourceAddressPrefix: '10.20.0.0/24'
          destinationAddressPrefix: '*'
        }
      }
      {
        name: 'Deny-Other-VNet'
        properties: {
          priority: 4000
          direction: 'Inbound'
          access: 'Deny'
          protocol: '*'
          sourcePortRange: '*'
          destinationPortRange: '*'
          sourceAddressPrefix: 'VirtualNetwork'
          destinationAddressPrefix: '*'
        }
      }
    ]
  }
}

resource nsg_shop_data 'Microsoft.Network/networkSecurityGroups@2024-05-01' = {
  name: 'nsg-shop-data'
  location: location
  properties: {
    securityRules: [
      {
        name: 'Allow-Web-Postgres'
        properties: {
          priority: 100
          direction: 'Inbound'
          access: 'Allow'
          protocol: 'Tcp'
          sourcePortRange: '*'
          destinationPortRange: '5432'
          sourceAddressPrefix: '10.20.1.0/24'
          destinationAddressPrefix: '*'
        }
      }
      {
        name: 'Deny-Other-VNet'
        properties: {
          priority: 4000
          direction: 'Inbound'
          access: 'Deny'
          protocol: '*'
          sourcePortRange: '*'
          destinationPortRange: '*'
          sourceAddressPrefix: 'VirtualNetwork'
          destinationAddressPrefix: '*'
        }
      }
    ]
  }
}

resource pip_agw_shop 'Microsoft.Network/publicIPAddresses@2024-05-01' = {
  name: 'pip-agw-shop'
  location: location
  sku: {
    name: 'Standard'
  }
  properties: {
    publicIPAllocationMethod: 'Static'
    publicIPAddressVersion: 'IPv4'
  }
}

resource pip_nat_shop 'Microsoft.Network/publicIPAddresses@2024-05-01' = {
  name: 'pip-nat-shop'
  location: location
  sku: {
    name: 'Standard'
  }
  properties: {
    publicIPAllocationMethod: 'Static'
    publicIPAddressVersion: 'IPv4'
  }
}

resource nat_shop 'Microsoft.Network/natGateways@2024-05-01' = {
  name: 'nat-shop'
  location: location
  sku: {
    name: 'Standard'
  }
  properties: {
    publicIpAddresses: [
      {
        id: pip_nat_shop.id
      }
    ]
  }
}

resource vnet_shop 'Microsoft.Network/virtualNetworks@2024-05-01' = {
  name: 'vnet-shop'
  location: location
  properties: {
    addressSpace: {
      addressPrefixes: [
        '10.20.0.0/16'
      ]
    }
    subnets: [
      {
        name: 'snet-appgw'
        properties: {
          addressPrefix: '10.20.0.0/24'
          networkSecurityGroup: {
            id: nsg_shop_appgw.id
          }
        }
      }
      {
        name: 'snet-web'
        properties: {
          addressPrefix: '10.20.1.0/24'
          networkSecurityGroup: {
            id: nsg_shop_web.id
          }
          natGateway: {
            id: nat_shop.id
          }
          defaultOutboundAccess: false
        }
      }
      {
        name: 'snet-data'
        properties: {
          addressPrefix: '10.20.2.0/24'
          networkSecurityGroup: {
            id: nsg_shop_data.id
          }
          defaultOutboundAccess: false
        }
      }
    ]
  }
}

resource waf_shop 'Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies@2024-05-01' = {
  name: 'waf-shop'
  location: location
  properties: {
    policySettings: {
      state: 'Enabled'
      mode: 'Prevention'
      requestBodyCheck: true
      maxRequestBodySizeInKb: 128
      fileUploadLimitInMb: 100
    }
    customRules: [
      {
        name: 'BlockPath1'
        priority: 10
        state: 'Enabled'
        ruleType: 'MatchRule'
        action: 'Block'
        matchConditions: [
          {
            matchVariables: [
              {
                variableName: 'RequestUri'
              }
            ]
            operator: 'BeginsWith'
            matchValues: [
              '/admin'
            ]
            transforms: [
              'Lowercase'
            ]
          }
        ]
      }
    ]
    managedRules: {
      managedRuleSets: [
        {
          ruleSetType: 'Microsoft_DefaultRuleSet'
          ruleSetVersion: '2.1'
        }
      ]
    }
  }
}

resource company_local 'Microsoft.Network/dnsZones@2018-05-01' = {
  name: 'company.local'
  location: 'global'
}

resource company_local_shop 'Microsoft.Network/dnsZones/A@2018-05-01' = {
  parent: company_local
  name: 'shop'
  properties: {
    TTL: 60
    targetResource: {
      id: pip_agw_shop.id
    }
  }
}

resource agw_shop 'Microsoft.Network/applicationGateways@2024-05-01' = {
  name: 'agw-shop'
  location: location
  properties: {
    sku: {
      name: 'WAF_v2'
      tier: 'WAF_v2'
      capacity: 1
    }
    firewallPolicy: {
      id: waf_shop.id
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
            id: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-shop', 'snet-appgw')
          }
        }
      }
    ]
    frontendIPConfigurations: [
      {
        name: 'frontend-ip'
        properties: {
          publicIPAddress: {
            id: pip_agw_shop.id
          }
        }
      }
    ]
    frontendPorts: [
      {
        name: 'port-80'
        properties: {
          port: 80
        }
      }
      {
        name: 'port-443'
        properties: {
          port: 443
        }
      }
    ]
    backendAddressPools: [
      {
        name: 'pool-web'
        properties: {
          backendAddresses: [
            {
              ipAddress: '10.20.1.4'
            }
            {
              ipAddress: '10.20.1.5'
            }
          ]
        }
      }
    ]
    probes: [
      {
        name: 'pool-web-probe'
        properties: {
          protocol: 'Http'
          host: '127.0.0.1'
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
        name: 'pool-web-settings'
        properties: {
          port: 8080
          protocol: 'Http'
          cookieBasedAffinity: 'Disabled'
          requestTimeout: 30
          probe: {
            id: resourceId('Microsoft.Network/applicationGateways/probes', 'agw-shop', 'pool-web-probe')
          }
        }
      }
    ]
    httpListeners: [
      {
        name: 'http-80'
        properties: {
          frontendIPConfiguration: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendIPConfigurations', 'agw-shop', 'frontend-ip')
          }
          frontendPort: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendPorts', 'agw-shop', 'port-80')
          }
          protocol: 'Http'
        }
      }
      {
        name: 'https-443'
        properties: {
          frontendIPConfiguration: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendIPConfigurations', 'agw-shop', 'frontend-ip')
          }
          frontendPort: {
            id: resourceId('Microsoft.Network/applicationGateways/frontendPorts', 'agw-shop', 'port-443')
          }
          protocol: 'Https'
          sslCertificate: {
            id: resourceId('Microsoft.Network/applicationGateways/sslCertificates', 'agw-shop', 'listener-cert')
          }
        }
      }
    ]
    requestRoutingRules: [
      {
        name: 'http-80-rule'
        properties: {
          ruleType: 'Basic'
          priority: 100
          httpListener: {
            id: resourceId('Microsoft.Network/applicationGateways/httpListeners', 'agw-shop', 'http-80')
          }
          backendAddressPool: {
            id: resourceId('Microsoft.Network/applicationGateways/backendAddressPools', 'agw-shop', 'pool-web')
          }
          backendHttpSettings: {
            id: resourceId(
              'Microsoft.Network/applicationGateways/backendHttpSettingsCollection',
              'agw-shop',
              'pool-web-settings'
            )
          }
        }
      }
      {
        name: 'https-443-rule'
        properties: {
          ruleType: 'Basic'
          priority: 110
          httpListener: {
            id: resourceId('Microsoft.Network/applicationGateways/httpListeners', 'agw-shop', 'https-443')
          }
          backendAddressPool: {
            id: resourceId('Microsoft.Network/applicationGateways/backendAddressPools', 'agw-shop', 'pool-web')
          }
          backendHttpSettings: {
            id: resourceId(
              'Microsoft.Network/applicationGateways/backendHttpSettingsCollection',
              'agw-shop',
              'pool-web-settings'
            )
          }
        }
      }
    ]
  }
  dependsOn: [
    vnet_shop
  ]
}

resource vm_shop_web_01_nic 'Microsoft.Network/networkInterfaces@2024-05-01' = {
  name: 'vm-shop-web-01-nic'
  location: location
  properties: {
    enableIPForwarding: false
    ipConfigurations: [
      {
        name: 'ipconfig1'
        properties: {
          subnet: {
            id: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-shop', 'snet-web')
          }
          privateIPAllocationMethod: 'Static'
          privateIPAddress: '10.20.1.4'
        }
      }
    ]
  }
  dependsOn: [
    vnet_shop
  ]
}

resource vm_shop_web_01 'Microsoft.Compute/virtualMachines@2024-07-01' = {
  name: 'vm-shop-web-01'
  location: location
  zones: [
    '1'
  ]
  properties: {
    hardwareProfile: {
      vmSize: 'Standard_B2s'
    }
    storageProfile: {
      imageReference: {
        publisher: 'Canonical'
        offer: 'ubuntu-24_04-lts'
        sku: 'server'
        version: 'latest'
      }
      osDisk: {
        createOption: 'FromImage'
        managedDisk: {
          storageAccountType: 'StandardSSD_LRS'
        }
      }
    }
    osProfile: {
      computerName: 'vm-shop-web-01'
      adminUsername: adminUsername
      linuxConfiguration: {
        disablePasswordAuthentication: true
        ssh: {
          publicKeys: [
            {
              path: '/home/${adminUsername}/.ssh/authorized_keys'
              keyData: sshPublicKey
            }
          ]
        }
      }
    }
    networkProfile: {
      networkInterfaces: [
        {
          id: vm_shop_web_01_nic.id
        }
      ]
    }
  }
}

resource vm_shop_web_02_nic 'Microsoft.Network/networkInterfaces@2024-05-01' = {
  name: 'vm-shop-web-02-nic'
  location: location
  properties: {
    enableIPForwarding: false
    ipConfigurations: [
      {
        name: 'ipconfig1'
        properties: {
          subnet: {
            id: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-shop', 'snet-web')
          }
          privateIPAllocationMethod: 'Static'
          privateIPAddress: '10.20.1.5'
        }
      }
    ]
  }
  dependsOn: [
    vnet_shop
  ]
}

resource vm_shop_web_02 'Microsoft.Compute/virtualMachines@2024-07-01' = {
  name: 'vm-shop-web-02'
  location: location
  zones: [
    '2'
  ]
  properties: {
    hardwareProfile: {
      vmSize: 'Standard_B2s'
    }
    storageProfile: {
      imageReference: {
        publisher: 'Canonical'
        offer: 'ubuntu-24_04-lts'
        sku: 'server'
        version: 'latest'
      }
      osDisk: {
        createOption: 'FromImage'
        managedDisk: {
          storageAccountType: 'StandardSSD_LRS'
        }
      }
    }
    osProfile: {
      computerName: 'vm-shop-web-02'
      adminUsername: adminUsername
      linuxConfiguration: {
        disablePasswordAuthentication: true
        ssh: {
          publicKeys: [
            {
              path: '/home/${adminUsername}/.ssh/authorized_keys'
              keyData: sshPublicKey
            }
          ]
        }
      }
    }
    networkProfile: {
      networkInterfaces: [
        {
          id: vm_shop_web_02_nic.id
        }
      ]
    }
  }
}

resource vm_shop_db_nic 'Microsoft.Network/networkInterfaces@2024-05-01' = {
  name: 'vm-shop-db-nic'
  location: location
  properties: {
    enableIPForwarding: false
    ipConfigurations: [
      {
        name: 'ipconfig1'
        properties: {
          subnet: {
            id: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-shop', 'snet-data')
          }
          privateIPAllocationMethod: 'Static'
          privateIPAddress: '10.20.2.4'
        }
      }
    ]
  }
  dependsOn: [
    vnet_shop
  ]
}

resource vm_shop_db 'Microsoft.Compute/virtualMachines@2024-07-01' = {
  name: 'vm-shop-db'
  location: location
  zones: [
    '1'
  ]
  properties: {
    hardwareProfile: {
      vmSize: 'Standard_D2s_v5'
    }
    storageProfile: {
      imageReference: {
        publisher: 'Canonical'
        offer: 'ubuntu-24_04-lts'
        sku: 'server'
        version: 'latest'
      }
      osDisk: {
        createOption: 'FromImage'
        managedDisk: {
          storageAccountType: 'StandardSSD_LRS'
        }
      }
    }
    osProfile: {
      computerName: 'vm-shop-db'
      adminUsername: adminUsername
      linuxConfiguration: {
        disablePasswordAuthentication: true
        ssh: {
          publicKeys: [
            {
              path: '/home/${adminUsername}/.ssh/authorized_keys'
              keyData: sshPublicKey
            }
          ]
        }
      }
    }
    networkProfile: {
      networkInterfaces: [
        {
          id: vm_shop_db_nic.id
        }
      ]
    }
  }
}
