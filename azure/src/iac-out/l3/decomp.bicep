@description('Azure region for all resources')
param location string = resourceGroup().location

@description('Admin user on the VMs')
param adminUsername string = 'azureuser'

@description('SSH public key for the VMs')
param sshPublicKey string

resource nsg_spokes 'Microsoft.Network/networkSecurityGroups@2024-05-01' = {
  name: 'nsg-spokes'
  location: location
  properties: {
    securityRules: []
  }
}

resource vnet_spoke_a 'Microsoft.Network/virtualNetworks@2024-05-01' = {
  name: 'vnet-spoke-a'
  location: location
  properties: {
    addressSpace: {
      addressPrefixes: [
        '10.10.0.0/16'
      ]
    }
    subnets: [
      {
        name: 'snet-app'
        properties: {
          addressPrefix: '10.10.1.0/24'
          networkSecurityGroup: {
            id: nsg_spokes.id
          }
          defaultOutboundAccess: false
        }
      }
    ]
  }
}

resource vnet_spoke_b 'Microsoft.Network/virtualNetworks@2024-05-01' = {
  name: 'vnet-spoke-b'
  location: location
  properties: {
    addressSpace: {
      addressPrefixes: [
        '10.20.0.0/16'
      ]
    }
    subnets: [
      {
        name: 'snet-app'
        properties: {
          addressPrefix: '10.20.1.0/24'
          networkSecurityGroup: {
            id: nsg_spokes.id
          }
          defaultOutboundAccess: false
        }
      }
    ]
  }
}

resource vm_spoke_a_nic 'Microsoft.Network/networkInterfaces@2024-05-01' = {
  name: 'vm-spoke-a-nic'
  location: location
  properties: {
    enableIPForwarding: false
    ipConfigurations: [
      {
        name: 'ipconfig1'
        properties: {
          subnet: {
            id: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-spoke-a', 'snet-app')
          }
          privateIPAllocationMethod: 'Static'
          privateIPAddress: '10.10.1.4'
        }
      }
    ]
  }
  dependsOn: [
    vnet_spoke_a
  ]
}

resource vm_spoke_a 'Microsoft.Compute/virtualMachines@2024-07-01' = {
  name: 'vm-spoke-a'
  location: location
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
      computerName: 'vm-spoke-a'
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
          id: vm_spoke_a_nic.id
        }
      ]
    }
  }
}

resource vm_spoke_b_nic 'Microsoft.Network/networkInterfaces@2024-05-01' = {
  name: 'vm-spoke-b-nic'
  location: location
  properties: {
    enableIPForwarding: false
    ipConfigurations: [
      {
        name: 'ipconfig1'
        properties: {
          subnet: {
            id: resourceId('Microsoft.Network/virtualNetworks/subnets', 'vnet-spoke-b', 'snet-app')
          }
          privateIPAllocationMethod: 'Static'
          privateIPAddress: '10.20.1.4'
        }
      }
    ]
  }
  dependsOn: [
    vnet_spoke_b
  ]
}

resource vm_spoke_b 'Microsoft.Compute/virtualMachines@2024-07-01' = {
  name: 'vm-spoke-b'
  location: location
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
      computerName: 'vm-spoke-b'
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
          id: vm_spoke_b_nic.id
        }
      ]
    }
  }
}
